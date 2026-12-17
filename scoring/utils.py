import csv
import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from io import StringIO

import numpy as np
from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import (
    QuerySet,
    Q,
    Sum,
    IntegerField,
    FloatField,
    OuterRef,
    Exists,
    When,
    Value,
    ExpressionWrapper,
    F,
    Case,
    Count,
    Func,
)
from django.db.models.functions import Coalesce, ExtractYear, Power
from django.utils import timezone
from django.utils.timezone import make_aware
from sql_util.aggregates import SubqueryAggregate

from comments.models import Comment
from posts.models import Post
from projects.models import Project
from projects.permissions import ObjectPermission
from questions.cache import invalidate_average_coverage_cache
from questions.constants import UnsuccessfulResolutionType
from questions.models import Question, Forecast
from questions.types import AggregationMethod, SHADOW_AGGREGATION_METHODS
from scoring.constants import ScoreTypes, LeaderboardScoreTypes
from scoring.models import (
    ArchivedScore,
    ExclusionStatuses,
    Score,
    LeaderboardEntry,
    Leaderboard,
    MedalExclusionRecord,
    LeaderboardsRanksEntry,
)
from scoring.score_math import evaluate_question
from users.models import User
from users.services.profile_stats import (
    generate_question_scores,
    get_calibration_curve_data,
    get_forecasting_stats_data,
    get_score_histogram_data,
    get_score_scatter_plot_data,
)
from utils.cache import cached_singleton
from utils.dtypes import generate_map_from_list
from utils.the_math.measures import decimal_h_index


logger = logging.getLogger(__name__)


def get_question_scores(
    question: Question,
    resolution: str | None,
    spot_scoring_time: datetime | None = None,
    score_types: list[str] | None = None,
    aggregation_methods: list[AggregationMethod] | None = None,
    only_include_user_ids: list[int] | None = None,
    forecast_horizon_start: datetime | None = None,
) -> list[Score]:
    if aggregation_methods is None:
        aggregation_methods = [
            AggregationMethod.RECENCY_WEIGHTED,
            AggregationMethod.UNWEIGHTED,
        ]
        if settings.SHADOW_AGGREGATIONS_ENABLED:
            aggregation_methods += SHADOW_AGGREGATION_METHODS
    if not spot_scoring_time:
        spot_scoring_time = question.get_spot_scoring_time()
    score_types = score_types or [s for s in ScoreTypes if s != ScoreTypes.MANUAL]

    new_scores = evaluate_question(
        question=question,
        resolution=resolution,
        score_types=score_types,
        spot_forecast_time=spot_scoring_time,
        aggregation_methods=aggregation_methods,
        only_include_user_ids=only_include_user_ids,
        forecast_horizon_start=forecast_horizon_start,
    )
    return new_scores


def score_question(
    question: Question,
    resolution: str | None,
    spot_scoring_time: datetime | None = None,
    score_types: list[str] | None = None,
    aggregation_methods: list[AggregationMethod] | None = None,
    only_include_user_ids: list[int] | None = None,
    protect_uncalculated_scores: bool = False,
):
    score_types = score_types or [s for s in ScoreTypes if s != ScoreTypes.MANUAL]
    new_scores = get_question_scores(
        question=question,
        resolution=resolution,
        spot_scoring_time=spot_scoring_time,
        score_types=score_types,
        aggregation_methods=aggregation_methods,
        only_include_user_ids=only_include_user_ids,
    )
    previous_scores = Score.objects.filter(
        question=question, score_type__in=score_types
    )
    previous_scores_map = {
        (score.user_id, score.aggregation_method, score.score_type): score.id
        for score in previous_scores
    }
    seen = set()
    for new_score in new_scores:
        previous_score_id = previous_scores_map.get(
            (new_score.user_id, new_score.aggregation_method, new_score.score_type)
        )
        if previous_score_id:
            seen.add(previous_score_id)

        new_score.id = previous_score_id
        new_score.question = question
        new_score.edited_at = question.resolution_set_time

    with transaction.atomic():
        scores_to_delete = previous_scores
        if protect_uncalculated_scores:
            scores_to_delete = scores_to_delete.filter(id__in=seen)
        scores_to_delete.delete()
        Score.objects.bulk_create(new_scores, batch_size=500)

    invalidate_average_coverage_cache([question])
    invalidate_clipped_scores_cache(question)


# Score types whose value and coverage depend on the forecast horizon's start.
# Spot scores are evaluated at a single point in time and are unaffected.
HORIZON_DEPENDENT_SCORE_TYPES = (
    ScoreTypes.PEER,
    ScoreTypes.BASELINE,
    ScoreTypes.RELATIVE_LEGACY,
)
CLIPPED_SCORES_CACHE_TIMEOUT = 60 * 60 * 24 * 7
# Leaderboards that concluded (finalize_time, or the project's close_date)
# before this date keep scoring every question over its full lifetime, so past
# results, medals and prizes do not change - even on a forced recalculation.
# Set to the date the tournament-start horizon was released. The help text and
# FAQ deliberately don't repeat the date, so only this constant needs changing.
HORIZON_CLIPPING_CUTOFF = make_aware(datetime(2026, 11, 6))


def _clipped_scores_version_key(question_id: int) -> str:
    return f"clipped_scores_version:{question_id}"


def invalidate_clipped_scores_cache(question: Question) -> None:
    # Bumping the version orphans every cached clipped score for this question,
    # whatever horizon start it was computed with.
    cache.set(
        _clipped_scores_version_key(question.id), timezone.now().timestamp(), None
    )


def get_leaderboard_horizon_start(leaderboard: Leaderboard) -> datetime | None:
    """
    The time from which a project leaderboard scores its questions.

    A tournament can include questions that opened before the tournament started.
    Scoring those over their full lifetime would make full coverage impossible for
    anyone who joined with the tournament, and would reward forecasts made before
    it began. Such questions are therefore scored on the leaderboard as if they
    opened at the leaderboard's start_time (or the project's start_date). The
    question's own stored scores are unchanged.

    Only tournaments and question series are clipped, since their start date
    marks the start of the competition. Returns None when no clipping applies:
    other project types (global leaderboards, communities, ...), leaderboards
    without a start date, spot-scored leaderboards, leaderboards that concluded
    before HORIZON_CLIPPING_CUTOFF, and leaderboards with no finalize_time or
    close_date that were created before it.
    """
    project = leaderboard.project
    if project is None or project.type not in (
        Project.ProjectTypes.TOURNAMENT,
        Project.ProjectTypes.QUESTION_SERIES,
    ):
        return None
    concluded_at = leaderboard.finalize_time or project.close_date
    if concluded_at and concluded_at < HORIZON_CLIPPING_CUTOFF:
        return None
    if (
        concluded_at is None
        and leaderboard.created_at
        and leaderboard.created_at < HORIZON_CLIPPING_CUTOFF
    ):
        # Without a finalize_time or close_date there is no conclusion date to
        # compare, so decide by when the leaderboard was created. This never
        # changes, so a leaderboard that is force-finalized later keeps the
        # same scoring rule for its final results, breakdowns and force updates.
        return None
    if leaderboard.score_type in (
        LeaderboardScoreTypes.COMMENT_INSIGHT,
        LeaderboardScoreTypes.QUESTION_WRITING,
        LeaderboardScoreTypes.MANUAL,
        LeaderboardScoreTypes.SPOT_PEER_TOURNAMENT,
        LeaderboardScoreTypes.SPOT_BASELINE_TOURNAMENT,
    ):
        return None
    return leaderboard.start_time or project.start_date


def question_needs_clipping(question: Question, horizon_start: datetime | None) -> bool:
    """
    True if the question opened before `horizon_start` and was still open then.
    Questions that closed (early or on schedule) before the start keep their
    full-lifetime scores rather than scoring zero for everyone.
    """
    if not (horizon_start and question.open_time and question.scheduled_close_time):
        return False
    question_end = min(
        question.scheduled_close_time,
        question.actual_close_time or question.scheduled_close_time,
    )
    return question.open_time < horizon_start < question_end


def get_clipped_question_scores(
    question: Question,
    score_type: str,
    horizon_start: datetime,
    aggregation_methods: list[AggregationMethod],
) -> list[Score]:
    """
    Unsaved Scores for `question`'s users and the given `aggregation_methods`,
    evaluated with its forecast horizon starting at `horizon_start`. Cached
    until the question is rescored.
    """
    aggregation_methods = sorted(set(aggregation_methods))
    version = cache.get(_clipped_scores_version_key(question.id), 0)
    key = (
        f"clipped_scores:{question.id}:{version}:{score_type}:"
        f"{','.join(aggregation_methods)}:"
        f"{horizon_start.timestamp()}:{question.resolution}:"
        f"{question.resolution_set_time.timestamp() if question.resolution_set_time else ''}"
    )
    rows = cache.get(key)
    if rows is None:
        scores = get_question_scores(
            question=question,
            resolution=question.resolution,
            score_types=[score_type],
            aggregation_methods=aggregation_methods,
            forecast_horizon_start=horizon_start,
        )
        rows = [(s.user_id, s.aggregation_method, s.score, s.coverage) for s in scores]
        cache.set(key, rows, CLIPPED_SCORES_CACHE_TIMEOUT)
    return [
        Score(
            question=question,
            user_id=user_id,
            aggregation_method=aggregation_method,
            score=score,
            coverage=coverage,
            score_type=score_type,
            edited_at=question.resolution_set_time,
        )
        for user_id, aggregation_method, score, coverage in rows
    ]


def get_archived_question_score_types(
    question_score_types: dict[int, str],
) -> set[tuple[int, str]]:
    """
    Returns the (question_id, score_type) pairs, out of those given, that have
    any ArchivedScore. Such questions are never clipped.
    """
    if not question_score_types:
        return set()
    pairs = set(
        ArchivedScore.objects.filter(
            question_id__in=question_score_types.keys(),
            score_type__in=set(question_score_types.values()),
        ).values_list("question_id", "score_type")
    )
    return {
        (question_id, score_type)
        for question_id, score_type in pairs
        if question_score_types[question_id] == score_type
    }


def apply_leaderboard_horizon(
    scores: list[Score | ArchivedScore],
    leaderboard: Leaderboard,
    user_ids: set[int] | None = None,
) -> list[Score | ArchivedScore]:
    """
    Replaces the stored Scores of questions that opened before the leaderboard's
    start with Scores computed from that start (see get_leaderboard_horizon_start).
    Only the aggregation methods present in `scores` are recomputed. If
    `user_ids` is given, only those users' recomputed scores are kept.

    Questions with any ArchivedScore of the score type are never clipped. This
    is checked against the database rather than `scores`, so the leaderboard and
    a single user's contributions make the same decision.
    """
    horizon_start = get_leaderboard_horizon_start(leaderboard)
    if not horizon_start:
        return scores
    to_rescore: dict[int, tuple[Question, str]] = {}
    methods: dict[int, set[AggregationMethod]] = defaultdict(set)
    for score in scores:
        if isinstance(score, ArchivedScore):
            continue
        if score.score_type not in HORIZON_DEPENDENT_SCORE_TYPES:
            continue
        if question_needs_clipping(score.question, horizon_start):
            to_rescore[score.question_id] = (score.question, score.score_type)
            if score.aggregation_method:
                methods[score.question_id].add(score.aggregation_method)
    if not to_rescore:
        return scores
    archived = get_archived_question_score_types(
        {question_id: score_type for question_id, (_, score_type) in to_rescore.items()}
    )
    to_rescore = {
        question_id: (question, score_type)
        for question_id, (question, score_type) in to_rescore.items()
        if (question_id, score_type) not in archived
    }
    if not to_rescore:
        return scores

    new_scores = [s for s in scores if s.question_id not in to_rescore]
    for question_id, (question, score_type) in to_rescore.items():
        for score in get_clipped_question_scores(
            question, score_type, horizon_start, list(methods[question_id])
        ):
            if user_ids is None or score.user_id in user_ids:
                new_scores.append(score)
    return new_scores


def retrieve_question_scores(
    questions: list[Question],
    leaderboard: Leaderboard,
) -> list[Score | ArchivedScore]:
    score_type = LeaderboardScoreTypes.get_base_score(leaderboard.score_type) or F(
        "question__default_score_type"
    )
    qs_filters = {
        "question__in": questions,
        "score_type": score_type,
    }

    finalize_time = leaderboard.finalize_time or (
        leaderboard.project.close_date if leaderboard.project else None
    )
    if finalize_time:
        qs_filters["question__scheduled_close_time__lte"] = finalize_time
        qs_filters["question__resolution_set_time__lte"] = finalize_time

    user_list = leaderboard.user_list.all()
    if user_list:
        qs_filters["user__in"] = user_list.values_list("id", flat=True)

    archived_scores = ArchivedScore.objects.filter(**qs_filters).prefetch_related(
        "question"
    )
    calculated_scores = Score.objects.filter(**qs_filters).prefetch_related("question")

    archived_scores_subquery = ArchivedScore.objects.filter(
        question_id=OuterRef("question_id"),
        user_id=OuterRef("user_id"),
        aggregation_method=OuterRef("aggregation_method"),
        score_type=score_type,
    )
    if finalize_time:
        archived_scores_subquery = archived_scores_subquery.filter(
            question__scheduled_close_time__lte=finalize_time,
            question__resolution_set_time__lte=finalize_time,
        )

    calculated_scores = calculated_scores.annotate(
        archived_exists=Exists(archived_scores_subquery)
    ).filter(archived_exists=False)

    scores = list(archived_scores) + list(calculated_scores)
    scores = apply_leaderboard_horizon(
        scores,
        leaderboard,
        user_ids=set(user_list.values_list("id", flat=True)) if user_list else None,
    )
    scores = sorted(scores, key=lambda x: x.user_id or x.score)

    return scores


def generate_entries_from_scores(
    scores: list[Score | ArchivedScore],
    questions: list[Question],
    leaderboard: Leaderboard,
) -> list[LeaderboardEntry]:
    entries: dict[int | AggregationMethod, LeaderboardEntry] = {}
    now = timezone.now()
    maximum_coverage = sum(
        q.question_weight
        for q in questions
        if q.resolution and q.resolution not in UnsuccessfulResolutionType
    )
    for score in scores:
        identifier = score.user_id or score.aggregation_method
        if identifier not in entries:
            entries[identifier] = LeaderboardEntry(
                user_id=score.user_id,
                aggregation_method=score.aggregation_method,
                score=0,
                coverage=0,
                contribution_count=0,
                calculated_on=now,
            )
        entries[identifier].score += score.score * score.question.question_weight
        entries[identifier].coverage += score.coverage * score.question.question_weight
        entries[identifier].contribution_count += 1
    if leaderboard.score_type == LeaderboardScoreTypes.PEER_GLOBAL:
        for entry in entries.values():
            entry.score /= max(30, entry.coverage)
    elif leaderboard.score_type == LeaderboardScoreTypes.PEER_GLOBAL_LEGACY:
        for entry in entries.values():
            entry.score /= max(40, entry.contribution_count)
    elif leaderboard.score_type in (
        LeaderboardScoreTypes.PEER_TOURNAMENT,
        LeaderboardScoreTypes.DEFAULT,
        LeaderboardScoreTypes.SPOT_PEER_TOURNAMENT,
        LeaderboardScoreTypes.SPOT_BASELINE_TOURNAMENT,
    ):
        for entry in entries.values():
            entry.take = max(entry.score, 0) ** 2
    elif leaderboard.score_type == LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT:
        for entry in entries.values():
            entry.coverage /= maximum_coverage
            entry.take = entry.coverage * np.exp(entry.score)
        return sorted(entries.values(), key=lambda entry: entry.take, reverse=True)
    return sorted(entries.values(), key=lambda entry: entry.score, reverse=True)


def generate_scoring_leaderboard_entries(
    questions: list[Question],
    leaderboard: Leaderboard,
    scores: list[Score | ArchivedScore] | None = None,
) -> list[LeaderboardEntry]:
    if scores is None:
        scores = retrieve_question_scores(questions, leaderboard)
    return generate_entries_from_scores(scores, questions, leaderboard)


def generate_comment_insight_leaderboard_entries(
    leaderboard: Leaderboard,
) -> list[LeaderboardEntry]:
    now = timezone.now()
    if not leaderboard.project:
        return []

    if leaderboard.project.type == Project.ProjectTypes.SITE_MAIN:
        posts = Post.objects.filter_for_main_feed().exclude(
            curation_status__in=[
                Post.CurationStatus.DRAFT,
                Post.CurationStatus.PENDING,
                Post.CurationStatus.REJECTED,
                Post.CurationStatus.DELETED,
            ]
        )
    else:
        posts = Post.objects.filter(
            Q(projects=leaderboard.project) | Q(default_project=leaderboard.project)
        ).filter_published()

    comments = (
        Comment.objects.filter(
            created_at__lte=leaderboard.end_time or make_aware(datetime.max),
            on_post__in=posts,
        )
        .annotate(
            annotated_vote_score=Coalesce(
                SubqueryAggregate(
                    "comment_votes__direction",
                    filter=Q(
                        created_at__gte=leaderboard.start_time
                        or make_aware(datetime.min),
                        created_at__lte=(
                            leaderboard.end_time + timedelta(days=100)
                            if leaderboard.end_time
                            else make_aware(datetime.max)
                        ),
                    ),
                    aggregate=Sum,
                ),
                0,
                output_field=IntegerField(),
            )
        )
        .filter(annotated_vote_score__gt=0)
    )

    user_list = leaderboard.user_list.all()
    if user_list:
        comments = comments.filter(author__in=user_list)

    scores_for_author: dict[int, list[int]] = defaultdict(list)
    for author_id, vote_score in comments.values_list(
        "author_id", "annotated_vote_score"
    ).iterator():
        scores_for_author[author_id].append(vote_score)

    results = []
    for author_id, scores in scores_for_author.items():
        score = decimal_h_index(scores)
        if score > 0:
            results.append(
                LeaderboardEntry(
                    user_id=author_id,
                    score=score,
                    contribution_count=len(scores),
                    calculated_on=now,
                )
            )

    return sorted(results, key=lambda entry: entry.score, reverse=True)


def generate_question_writing_leaderboard_entries(
    questions: QuerySet[Question],
    leaderboard: Leaderboard,
) -> list[LeaderboardEntry]:
    now = timezone.now()
    questions = list(
        questions.select_related("post__author").prefetch_related(
            "post__coauthors", "post__projects"
        )
    )

    forecaster_ids_for_question: dict[int, set[int]] = defaultdict(set)
    for question_id, author_id in (
        Forecast.objects.filter(
            question__in=questions,
            start_time__gte=leaderboard.start_time or make_aware(datetime.min),
            start_time__lte=leaderboard.end_time or make_aware(datetime.max),
        )
        .values_list("question_id", "author_id")
        .distinct()
        .iterator()
    ):
        forecaster_ids_for_question[question_id].add(author_id)

    forecaster_ids_for_post: dict[Post, set[int]] = defaultdict(set)
    for question in questions:
        if question.post:
            forecaster_ids_for_post[question.post].update(
                forecaster_ids_for_question.get(question.pk, ())
            )

    exclusions: QuerySet[MedalExclusionRecord] = (
        MedalExclusionRecord.objects.all().select_related("user")
    )
    exclusion_dict: dict[User, list[MedalExclusionRecord]] = defaultdict(list)
    for exclusion in exclusions:
        exclusion_dict[exclusion.user].append(exclusion)

    user_list = list(leaderboard.user_list.all())
    scores_for_author: dict[User, list[float]] = defaultdict(list)
    for post, forecaster_ids in forecaster_ids_for_post.items():
        all_authors = [post.author] + list(post.coauthors.all())
        if user_list:
            all_authors = [a for a in all_authors if a in user_list]
        for author in all_authors:
            excluded = False
            for exclusion in exclusion_dict.get(author, []):
                # exclusion not applicable if post not published during exclusion period
                if (
                    exclusion.start_time and post.published_at < exclusion.start_time
                ) or (exclusion.end_time and post.published_at > exclusion.end_time):
                    continue
                if (
                    (exclusion.project_id is None and exclusion.leaderboard_id is None)
                    or (
                        exclusion.leaderboard_id
                        and exclusion.leaderboard_id == leaderboard.id
                    )
                    or (
                        exclusion.project_id
                        and (
                            exclusion.project_id == leaderboard.project_id
                            or exclusion.project_id == post.default_project_id
                            or (
                                exclusion.project_id
                                in post.projects.values_list("id", flat=True)
                            )
                        )
                    )
                ):
                    excluded = True
                    continue
                excluded = True
                break
            if not excluded:
                # we use the h-index by number of forecasters divided by 10
                scores_for_author[author].append(len(forecaster_ids) / 10)

    user_entries: dict[User, LeaderboardEntry] = dict()
    for user, scores in scores_for_author.items():
        if user not in user_entries:
            user_entries[user] = LeaderboardEntry(
                user_id=user.id,
                score=0,
                contribution_count=0,
                calculated_on=now,
            )
        score = decimal_h_index(scores)
        user_entries[user].score = score
        user_entries[user].contribution_count = len(scores)
    results = [e for e in user_entries.values()]
    return sorted(results, key=lambda e: e.score, reverse=True)


def generate_project_leaderboard(
    project: Project,
    leaderboard: Leaderboard | None = None,
    questions: QuerySet[Question] | list[Question] | None = None,
    scores: list[Score | ArchivedScore] | None = None,
) -> list[LeaderboardEntry]:
    """Calculates (does not save) LeaderboardEntries for a project."""

    leaderboard = leaderboard or project.primary_leaderboard
    if not leaderboard:
        raise ValueError("Leaderboard not found")

    leaderboard.project = project

    if leaderboard.score_type == LeaderboardScoreTypes.COMMENT_INSIGHT:
        return generate_comment_insight_leaderboard_entries(leaderboard)
    questions = questions or leaderboard.get_questions()
    if leaderboard.score_type == LeaderboardScoreTypes.QUESTION_WRITING:
        return generate_question_writing_leaderboard_entries(questions, leaderboard)
    # We have a scoring based leaderboard
    return generate_scoring_leaderboard_entries(questions, leaderboard, scores=scores)


def assign_exclusions_(
    entries: list[LeaderboardEntry],
    leaderboard: Leaderboard,
):
    # set up exclusions
    exclusion_records = MedalExclusionRecord.objects.filter(
        (Q(project__isnull=True) & Q(leaderboard__isnull=True))
        | Q(leaderboard=leaderboard)
        | Q(project=leaderboard.project),
    )
    start_time = leaderboard.start_time or (
        leaderboard.project.start_date if leaderboard.project else None
    )
    end_time = leaderboard.end_time or (
        leaderboard.project.close_date if leaderboard.project else None
    )
    finalize_time = leaderboard.finalize_time or (
        leaderboard.project.close_date if leaderboard.project else None
    )
    if start_time:
        exclusion_records = exclusion_records.filter(
            Q(end_time__isnull=True) | Q(end_time__gte=start_time)
        )
    if end_time:
        # only exclude by end_time if it's set
        exclusion_records = exclusion_records.filter(
            Q(start_time__isnull=True) | Q(start_time__lte=end_time)
        )
    elif finalize_time:
        # if end_time is not set, use finalize_time
        exclusion_records = exclusion_records.filter(
            Q(start_time__isnull=True) | Q(start_time__lte=finalize_time)
        )

    candidates: QuerySet[User] = User.objects.filter(
        id__in=[x.user_id for x in entries if x.user_id], is_active=True
    ).only("id", "is_bot", "is_primary_bot")

    exclusion_statuses: dict[None | int, ExclusionStatuses] = defaultdict(
        lambda: ExclusionStatuses.INCLUDE
    )
    # aggregations always excluded but shown
    exclusion_statuses[None] = ExclusionStatuses.EXCLUDE_AND_SHOW
    for exclusion in exclusion_records:
        # exclusions with higher exclusion levels override lower ones
        exclusion_statuses[exclusion.user_id] = max(
            exclusion_statuses[exclusion.user_id], exclusion.exclusion_status
        )
    for human in candidates.filter(is_bot=False):
        exclusion_statuses[human.id] = max(
            exclusion_statuses[human.id],
            leaderboard.human_exclusion_status,
        )
    for bot in candidates.filter(is_bot=True):
        exclusion_statuses[bot.id] = max(
            exclusion_statuses[bot.id],
            leaderboard.bot_exclusion_status,
        )
    # all non-primary bots are unconditionally excluded
    for user in candidates.filter(is_bot=True, is_primary_bot=False):
        exclusion_statuses[user.id] = ExclusionStatuses.EXCLUDE

    for entry in entries:
        entry.exclusion_status = exclusion_statuses[entry.user_id]
        # TODO: remove this exclusion once the RW aggregate is finalized
        if entry.aggregation_method == AggregationMethod.REPUTATION_WEIGHTED:
            entry.exclusion_status = ExclusionStatuses.EXCLUDE


def assign_ranks_(
    entries: list[LeaderboardEntry],
    leaderboard: Leaderboard,
):
    RelativeLegacy = LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT
    if leaderboard.score_type == RelativeLegacy:
        entries.sort(key=lambda entry: entry.take, reverse=True)
    else:
        entries.sort(key=lambda entry: entry.score, reverse=True)

    # set ranks
    rank = 1
    prev_entry = None
    for entry in entries:
        entry.rank = rank
        if leaderboard.score_type == RelativeLegacy:
            if prev_entry and np.isclose(entry.take, prev_entry.take):
                entry.rank = prev_entry.rank
        else:
            if prev_entry and np.isclose(entry.score, prev_entry.score):
                entry.rank = prev_entry.rank
        prev_entry = entry
        if entry.exclusion_status <= ExclusionStatuses.EXCLUDE_PRIZE_ONLY:
            rank += 1


LEADERBOARD_BOOTSTRAP_SAMPLES = 5000


def assign_confidence_intervals_(
    entries: list[LeaderboardEntry],
    scores: list[Score | ArchivedScore],
    leaderboard: Leaderboard,
    bootstrap_count: int = LEADERBOARD_BOOTSTRAP_SAMPLES,
    seed: int | None = None,
):
    """Sets 95% bootstrap confidence intervals for each entry's score and rank.

    Questions are resampled with replacement, entry scores are recomputed for
    every resample the same way `generate_entries_from_scores` does, and ranks
    are recomputed the same way `assign_ranks_` does (excluded entries do not
    take ranks), so `assign_exclusions_` must have been run first.

    The generator is seeded with the leaderboard id by default so that
    recomputing a leaderboard whose scores did not change yields identical
    intervals instead of Monte Carlo jitter.
    """
    if not entries or not scores or bootstrap_count <= 0:
        return
    if leaderboard.score_type not in (
        LeaderboardScoreTypes.PEER_TOURNAMENT,
        LeaderboardScoreTypes.DEFAULT,
        LeaderboardScoreTypes.SPOT_PEER_TOURNAMENT,
        LeaderboardScoreTypes.SPOT_BASELINE_TOURNAMENT,
        LeaderboardScoreTypes.BASELINE_GLOBAL,
        LeaderboardScoreTypes.PEER_GLOBAL,
        LeaderboardScoreTypes.PEER_GLOBAL_LEGACY,
        LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT,
    ):
        return

    entry_index = {
        (entry.user_id, entry.aggregation_method): i for i, entry in enumerate(entries)
    }
    question_ids = sorted({score.question_id for score in scores})
    question_index = {question_id: j for j, question_id in enumerate(question_ids)}
    entry_count, question_count = len(entries), len(question_ids)

    score_matrix = np.zeros((entry_count, question_count))
    coverage_matrix = np.zeros((entry_count, question_count))
    count_matrix = np.zeros((entry_count, question_count))
    question_weights = np.zeros(question_count)
    for score in scores:
        i = entry_index.get((score.user_id, score.aggregation_method))
        if i is None:
            continue
        j = question_index[score.question_id]
        weight = score.question.question_weight
        question_weights[j] = weight
        score_matrix[i, j] += score.score * weight
        coverage_matrix[i, j] += score.coverage * weight
        count_matrix[i, j] += 1

    # Resampling questions with replacement is equivalent to drawing
    # multinomial counts per question, which lets every bootstrap sample be
    # computed with a single matrix product.
    rng = np.random.default_rng(leaderboard.id if seed is None else seed)
    resample_counts = rng.multinomial(
        question_count,
        np.full(question_count, 1 / question_count),
        size=bootstrap_count,
    ).T
    boot_scores = score_matrix @ resample_counts
    if leaderboard.score_type == LeaderboardScoreTypes.PEER_GLOBAL:
        boot_scores /= np.maximum(30, coverage_matrix @ resample_counts)
    elif leaderboard.score_type == LeaderboardScoreTypes.PEER_GLOBAL_LEGACY:
        boot_scores /= np.maximum(40, count_matrix @ resample_counts)

    if leaderboard.score_type == LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT:
        boot_max_coverage = np.maximum(question_weights @ resample_counts, 1e-9)
        rank_keys = (coverage_matrix @ resample_counts) / boot_max_coverage
        rank_keys *= np.exp(boot_scores)
    else:
        rank_keys = boot_scores

    takes_rank = np.array(
        [
            entry.exclusion_status <= ExclusionStatuses.EXCLUDE_PRIZE_ONLY
            for entry in entries
        ]
    )
    boot_ranks = np.empty((entry_count, bootstrap_count), dtype=int)
    for b in range(bootstrap_count):
        keys = rank_keys[:, b]
        ranked_keys = np.sort(keys[takes_rank])
        boot_ranks[:, b] = 1 + (
            ranked_keys.size - np.searchsorted(ranked_keys, keys, side="right")
        )

    score_ci_lower = np.percentile(boot_scores, 2.5, axis=1)
    score_ci_upper = np.percentile(boot_scores, 97.5, axis=1)
    rank_ci_lower = np.percentile(boot_ranks, 2.5, axis=1, method="lower")
    rank_ci_upper = np.percentile(boot_ranks, 97.5, axis=1, method="higher")
    for i, entry in enumerate(entries):
        entry.ci_lower = float(score_ci_lower[i])
        entry.ci_upper = float(score_ci_upper[i])
        entry.rank_ci_lower = int(rank_ci_lower[i])
        entry.rank_ci_upper = int(rank_ci_upper[i])


def assign_prize_percentages_(
    entries: list[LeaderboardEntry], minimum_prize_percent: float
):
    # Distribute prize % according to take
    # anyone who takes less than the minimum gets redistributed up iteratively
    scoring_take = sum(
        (e.take or 0) * int(e.exclusion_status == ExclusionStatuses.INCLUDE)
        for e in entries
    )
    for entry in entries[::-1]:  # start in reverse
        entry.percent_prize = 0
        if entry.exclusion_status != ExclusionStatuses.INCLUDE or not entry.take:
            continue
        percent_prize = entry.take / (scoring_take or 1)
        if percent_prize < minimum_prize_percent:
            # remove take from pool since they don't get prize
            scoring_take -= entry.take
        else:
            entry.percent_prize = percent_prize
    percent_prize_sum = sum(entry.percent_prize for entry in entries) or 1
    for entry in entries:
        entry.percent_prize /= percent_prize_sum


def assign_medals_(
    entries: list[LeaderboardEntry],
):
    entries.sort(key=lambda entry: entry.rank)
    entry_count = len(
        [
            e
            for e in entries
            if e.exclusion_status <= ExclusionStatuses.EXCLUDE_PRIZE_ONLY
        ]
    )
    gold_rank = max(np.ceil(0.01 * entry_count), 1)
    silver_rank = max(np.ceil(0.02 * entry_count), 2)
    bronze_rank = max(np.ceil(0.05 * entry_count), 3)
    for entry in entries:
        if entry.exclusion_status > ExclusionStatuses.EXCLUDE_PRIZE_ONLY:
            continue
        elif entry.rank <= gold_rank:
            entry.medal = LeaderboardEntry.Medals.GOLD
        elif entry.rank <= silver_rank:
            entry.medal = LeaderboardEntry.Medals.SILVER
        elif entry.rank <= bronze_rank:
            entry.medal = LeaderboardEntry.Medals.BRONZE
        else:
            break


def calculate_medals_points_at_time(at_time):
    """
    Calculate the medal points for all users who have received a medal
    (either on global leaderboards or tournament leaderboards)
    The points are calculated based on this idea:

    medal points are 10 for gold, 4 for silver, and 1 for bronze
    tournament_rank = sum(
        [medal.points * exp(-2 * (now.year - medal.date.year)) for medal in tournament_medals]
    )
    … and similarly for other medal categories

    """

    # Look only at leaderboard entries which are closed before the timestamp
    relevant_entries_qs = LeaderboardEntry.objects.filter(
        Q(leaderboard__end_time__lte=at_time)
        | Q(leaderboard__project__close_date__lte=at_time),
        leaderboard__project__default_permission=ObjectPermission.FORECASTER,
    )

    # Get the age, in years, for each leaderboard, and use it to
    # exp-decay the points associated with each medal (older medals weigh less)
    leaderboard_age_expr = Case(
        When(
            leaderboard__project__type="tournament",
            then=(at_time.year - ExtractYear(F("leaderboard__project__close_date"))),
        ),
        When(
            leaderboard__end_time__isnull=False,
            then=(
                at_time.year
                - ExtractYear(
                    Func(
                        F("leaderboard__end_time"),
                        function="",  # 6month round the year to the closest one
                        template="(%(expressions)s - INTERVAL '6 MONTH')",
                    )
                )
            ),
        ),
        default=Value(0),
        output_field=IntegerField(),
    )

    base_points_expr = Case(
        When(medal=LeaderboardEntry.Medals.GOLD, then=Value(10)),
        When(medal=LeaderboardEntry.Medals.SILVER, then=Value(4)),
        When(medal=LeaderboardEntry.Medals.BRONZE, then=Value(1)),
        default=Value(0),
        output_field=IntegerField(),
    )

    # Decay the points
    decayed_points_by_age_vexpr = ExpressionWrapper(
        F("base_points") * Power(Value(2), -F("leaderboard_age")),
        output_field=FloatField(),
    )

    points_type_expr = Case(
        When(
            leaderboard__score_type__in=[
                LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT,
                LeaderboardScoreTypes.PEER_TOURNAMENT,
                LeaderboardScoreTypes.SPOT_PEER_TOURNAMENT,
                LeaderboardScoreTypes.SPOT_BASELINE_TOURNAMENT,
            ],
            then=Value(LeaderboardsRanksEntry.RankTypes.TOURNAMENTS_GLOBAL),
        ),
        When(
            leaderboard__score_type__in=[
                LeaderboardScoreTypes.PEER_GLOBAL,
                LeaderboardScoreTypes.PEER_GLOBAL_LEGACY,
            ],
            then=Value(LeaderboardsRanksEntry.RankTypes.PEER_GLOBAL),
        ),
        When(
            leaderboard__score_type__in=[
                LeaderboardScoreTypes.BASELINE_GLOBAL,
            ],
            then=Value(LeaderboardsRanksEntry.RankTypes.BASELINE_GLOBAL),
        ),
        When(
            leaderboard__score_type__in=[
                LeaderboardScoreTypes.COMMENT_INSIGHT,
            ],
            then=Value(LeaderboardsRanksEntry.RankTypes.COMMENTS_GLOBAL),
        ),
        When(
            leaderboard__score_type__in=[LeaderboardScoreTypes.QUESTION_WRITING],
            then=Value(LeaderboardsRanksEntry.RankTypes.QUESTIONS_GLOBAL),
        ),
    )

    points_qs = relevant_entries_qs.filter(medal__isnull=False).annotate(
        leaderboard_age=leaderboard_age_expr,
        base_points=base_points_expr,
        points=decayed_points_by_age_vexpr,
        points_type=points_type_expr,
    )

    totals = (
        relevant_entries_qs.filter(
            exclusion_status__lte=ExclusionStatuses.EXCLUDE_PRIZE_ONLY
        )
        .annotate(
            points_type=points_type_expr,
        )
        .values("points_type")
        .annotate(total_participants=Count("user", distinct=True))
    )

    points = (
        points_qs.values("user", "points_type")
        .annotate(
            total_points=Sum("points"),
        )
        .order_by("points_type", "-total_points")
    )

    return points, totals.values_list("points_type", "total_participants")


def update_medal_points_and_ranks(at_time=None):
    at_time = at_time or timezone.now()
    point_values, totals = calculate_medals_points_at_time(at_time)

    for points_type_dict in LeaderboardsRanksEntry.RankTypes.choices:
        points_type = points_type_dict[0]
        qs = point_values.filter(points_type=points_type)
        count = qs.count()
        logging.info(f"Updating {count} entries for {points_type}")
        if count < 1:
            continue
        total_participants = totals.get(points_type=points_type)[1]
        objects = []
        for idx, pv in enumerate(qs):
            obj = LeaderboardsRanksEntry(
                user_id=pv["user"],
                rank_type=points_type,
                points=pv["total_points"],
                rank_timestamp=at_time,
                rank=idx + 1,
                rank_total=total_participants,
            )

            objects.append(obj)

        LeaderboardsRanksEntry.objects.bulk_create(
            objs=objects,
            ignore_conflicts=False,
            update_conflicts=True,
            update_fields=[
                "user",
                "rank_type",
                "rank",
                "rank_total",
                "points",
                "rank_timestamp",
            ],
            unique_fields=["user", "rank_type"],
            batch_size=1000,
        )

        # Update the best rank related fields
        LeaderboardsRanksEntry.objects.filter(
            Q(best_rank__isnull=True)
            | Q(best_rank__gt=F("rank") * F("best_rank_total") / F("rank_total"))
        ).update(
            best_rank=F("rank"),
            best_rank_total=F("rank_total"),
            best_rank_timestamp=F("rank_timestamp"),
        )


def assign_prizes_(entries: list[LeaderboardEntry], prize_pool: Decimal):
    included = [e for e in entries if e.exclusion_status == ExclusionStatuses.INCLUDE]
    for entry in included:
        entry.prize = float(prize_pool or 0) * entry.percent_prize


def process_entries_for_leaderboard_(
    entries: list[LeaderboardEntry],
    project: Project,
    leaderboard: Leaderboard,
    force_finalize: bool = False,
    scores: list[Score | ArchivedScore] | None = None,
):
    assign_exclusions_(entries, leaderboard)
    assign_ranks_(entries, leaderboard)
    # Global leaderboards are too large to bootstrap and don't display CIs
    if scores and project and project.type != Project.ProjectTypes.SITE_MAIN:
        assign_confidence_intervals_(entries, scores, leaderboard)

    # assign prize percentages
    prize_pool = (
        leaderboard.prize_pool
        if leaderboard.prize_pool is not None
        else project.prize_pool
    )
    minimum_prize_percent = (
        float(leaderboard.minimum_prize_amount) / float(prize_pool) if prize_pool else 0
    )
    assign_prize_percentages_(entries, minimum_prize_percent)

    assign_prizes_(entries, prize_pool)
    # check if we're ready to finalize and assign medals/prizes if applicable
    finalize_time = leaderboard.finalize_time or (
        project.close_date if project else None
    )
    if force_finalize or (finalize_time and (timezone.now() >= finalize_time)):
        if (
            project
            and project.type
            in [
                Project.ProjectTypes.SITE_MAIN,
                Project.ProjectTypes.TOURNAMENT,
            ]
            and project.default_permission == ObjectPermission.FORECASTER
            and project.visibility == Project.Visibility.NORMAL
        ):
            assign_medals_(entries)
        # always set finalize
        Leaderboard.objects.filter(pk=leaderboard.pk).update(finalized=True)

    # save entries
    previous_entries_map = {
        (entry.user_id, entry.aggregation_method): entry.id
        for entry in leaderboard.entries.all()
    }

    for entry in entries:
        entry.leaderboard = leaderboard
        entry.id = previous_entries_map.get((entry.user_id, entry.aggregation_method))

    with transaction.atomic():
        leaderboard.entries.all().delete()
        LeaderboardEntry.objects.bulk_create(entries, batch_size=500)


def update_project_leaderboard(
    project: Project | None = None,
    leaderboard: Leaderboard | None = None,
    force_update: bool = False,
    force_finalize: bool = False,
) -> list[LeaderboardEntry]:
    if project is None and leaderboard is None:
        raise ValueError("Either project or leaderboard must be provided")

    leaderboard = leaderboard or project.primary_leaderboard
    project = project or leaderboard.project
    if not leaderboard:
        raise ValueError("Leaderboard not found")

    if leaderboard.score_type == LeaderboardScoreTypes.MANUAL:
        logger.info("%s is manual, not updating", leaderboard.name)
        return list(leaderboard.entries.all().order_by("rank"))

    if not force_update and leaderboard.finalized:
        logger.warning("%s is already finalized, not updating", str(leaderboard))
        return list(leaderboard.entries.all().order_by("rank"))

    questions = None
    scores = None
    if leaderboard.score_type not in (
        LeaderboardScoreTypes.COMMENT_INSIGHT,
        LeaderboardScoreTypes.QUESTION_WRITING,
    ):
        leaderboard.project = project
        questions = list(leaderboard.get_questions())
        scores = retrieve_question_scores(questions, leaderboard)

    # new entries
    new_entries = generate_project_leaderboard(
        project, leaderboard, questions=questions, scores=scores
    )

    # process entries
    process_entries_for_leaderboard_(
        new_entries,
        project,
        leaderboard,
        force_finalize=force_finalize,
        scores=scores,
    )
    return new_entries


def update_leaderboard_from_csv_data(
    leaderboard: Leaderboard, csv_data: str
) -> list[LeaderboardEntry]:
    """
    updates a maunal leaderboard directly from a csv file
    """
    if leaderboard.score_type != LeaderboardScoreTypes.MANUAL:
        raise ValueError("Leaderboard is not a manual leaderboard")

    reader = csv.DictReader(StringIO(csv_data))
    new_entries: list[LeaderboardEntry] = []

    for row in reader:
        user_id = row.get("user_id")
        aggregation_method = row.get("aggregation_method")
        score = row.get("score")
        take = row.get("take")
        rank = row.get("rank")
        exclusion_status = row.get("exclusion_status", 0)
        medal = row.get("medal")
        percent_prize = row.get("percent_prize")
        prize = row.get("prize")
        coverage = row.get("coverage")
        contribution_count = row.get("contribution_count")
        calculated_on = row.get("calculated_on")

        new_entry = LeaderboardEntry(
            user_id=user_id,
            aggregation_method=aggregation_method,
            score=score,
            take=take,
            rank=rank,
            exclusion_status=exclusion_status,
            medal=medal,
            percent_prize=percent_prize,
            prize=prize,
            coverage=coverage,
            contribution_count=contribution_count,
            calculated_on=calculated_on,
        )
        new_entries.append(new_entry)

    # save entries
    previous_entries_map = {
        (entry.user_id, entry.aggregation_method): entry.id
        for entry in leaderboard.entries.all()
    }

    for new_entry in new_entries:
        new_entry.leaderboard = leaderboard
        new_entry.id = previous_entries_map.get(
            (new_entry.user_id, new_entry.aggregation_method)
        )

    with transaction.atomic():
        leaderboard.entries.all().delete()
        LeaderboardEntry.objects.bulk_create(new_entries, batch_size=500)

    return new_entries


@dataclass
class Contribution:
    score: float | None
    coverage: float | None = None
    question: Question | None = None
    post: Post | None = None
    comment: Comment | None = None


def get_contribution_comment_insight(user: User, leaderboard: Leaderboard):
    if not leaderboard.project:
        return []
    if leaderboard.project.type == Project.ProjectTypes.SITE_MAIN:
        posts = Post.objects.filter_for_main_feed().filter_published()
    else:
        posts = Post.objects.filter(
            Q(projects=leaderboard.project) | Q(default_project=leaderboard.project)
        ).filter_published()

    comments = (
        Comment.objects.filter(
            on_post__in=posts,
            author=user,
            created_at__lte=leaderboard.end_time or make_aware(datetime.max),
            comment_votes__isnull=False,
            # The text of each contribution is returned to any caller
            is_soft_deleted=False,
            is_private=False,
        )
        .annotate(
            annotated_vote_score=SubqueryAggregate(
                "comment_votes__direction",
                filter=Q(
                    created_at__gte=leaderboard.start_time or make_aware(datetime.min),
                    created_at__lte=(
                        leaderboard.end_time + timedelta(days=100)
                        if leaderboard.end_time
                        else make_aware(datetime.max)
                    ),
                ),
                aggregate=Sum,
            )
        )
        .exclude(annotated_vote_score=0)
        .distinct("pk")
    )

    # Using Comment.prefetch_related("on_post") is not efficient in this scenario,
    # as we may retrieve 10k+ rows, each requiring a JOIN on a large Post record,
    # significantly slowing down serialization and data fetching.
    # Instead, we perform a custom mapping fetch to optimize this process.
    posts_map = {
        p.id: p for p in Post.objects.filter(comments__in=comments).distinct("pk")
    }
    contributions = [
        Contribution(
            score=comment.annotated_vote_score,
            post=posts_map[comment.on_post_id],
            comment=comment,
        )
        for comment in comments
    ]
    contributions = sorted(contributions, key=lambda c: c.score, reverse=True)

    h_index = decimal_h_index([c.score for c in contributions])
    min_score = contributions[: max(int(h_index), 1)][-1].score if contributions else 0
    return [c for c in contributions if c.score >= min_score]


def get_contribution_question_writing(user: User, leaderboard: Leaderboard):
    question_ids = list(
        leaderboard.get_questions()
        .filter(Q(post__author_id=user.id) | Q(post__coauthors=user))
        .distinct("id")
        .values_list("id", flat=True)
    )

    # Now fetch full questions for later iteration
    questions = list(
        Question.objects.filter(id__in=question_ids)
        .select_related("post__author")
        .prefetch_related("post__coauthors", "post__projects")
    )

    user_forecasts_map = generate_map_from_list(
        Forecast.objects.filter(
            question_id__in=question_ids,
            start_time__gte=leaderboard.start_time or make_aware(datetime.min),
            start_time__lte=leaderboard.end_time or make_aware(datetime.max),
        ).only("question_id", "author_id"),
        key=lambda forecast: forecast.question_id,
    )

    forecaster_ids_for_post: dict[Post, set[int]] = defaultdict(set)
    for question in questions:
        forecasts_during_period = user_forecasts_map.get(question.pk) or []
        forecasters = set(forecast.author_id for forecast in forecasts_during_period)

        if question.post:
            forecaster_ids_for_post[question.post].update(forecasters)

    exclusions = MedalExclusionRecord.objects.filter(user=user)
    contributions: list[Contribution] = []
    for post, forecaster_ids in forecaster_ids_for_post.items():
        excluded = False
        for exclusion in exclusions:
            # exclusion not applicable if post not published during exclusion period
            if (exclusion.start_time and post.published_at < exclusion.start_time) or (
                exclusion.end_time and post.published_at > exclusion.end_time
            ):
                continue
            if (
                (exclusion.project_id is None and exclusion.leaderboard_id is None)
                or (
                    exclusion.leaderboard_id
                    and exclusion.leaderboard_id == leaderboard.id
                )
                or (
                    exclusion.project_id
                    and (
                        exclusion.project_id == leaderboard.project_id
                        or exclusion.project_id == post.default_project_id
                        or (
                            exclusion.project_id
                            in post.projects.values_list("id", flat=True)
                        )
                    )
                )
            ):
                excluded = True
                continue
            excluded = True
            break
        if not excluded:
            # we use the h-index by number of forecasters divided by 10
            contributions.append(Contribution(score=len(forecaster_ids), post=post))

    contributions = sorted(contributions, key=lambda c: c.score, reverse=True)

    return contributions


def get_contributions(
    user: User,
    leaderboard: Leaderboard,
    with_live_coverage: bool = False,
) -> list[Contribution]:
    if leaderboard.score_type == LeaderboardScoreTypes.COMMENT_INSIGHT:
        return get_contribution_comment_insight(user, leaderboard)

    if leaderboard.score_type == LeaderboardScoreTypes.QUESTION_WRITING:
        return get_contribution_question_writing(user, leaderboard)

    # Scoring Leaderboards
    questions = (
        leaderboard.get_questions()
        .select_related("post")
        .filter(Q(post__published_at__lt=timezone.now()))
    )

    # Extract question IDs first to avoid complex subqueries in Score filters
    # This is much faster than using question__in=queryset which creates a subquery
    # Because PSQL recalculates it for every row
    question_ids = list(questions.values_list("id", flat=True))

    user_question_forecasts_map = generate_map_from_list(
        Forecast.objects.filter(question_id__in=question_ids, author_id=user.id),
        key=lambda f: f.question_id,
    )

    score_type = LeaderboardScoreTypes.get_base_score(leaderboard.score_type) or F(
        "question__default_score_type"
    )

    calculated_scores = Score.objects.filter(
        question_id__in=question_ids,
        user=user,
        score_type=score_type,
    ).select_related("question__post")
    archived_scores = ArchivedScore.objects.filter(
        question_id__in=question_ids,
        user=user,
        score_type=score_type,
    ).select_related("question__post")

    if leaderboard.finalize_time:
        calculated_scores = calculated_scores.filter(
            question__scheduled_close_time__lte=leaderboard.finalize_time,
            question__resolution_set_time__lte=leaderboard.finalize_time,
        ).prefetch_related("question")
        archived_scores = archived_scores.filter(
            question__scheduled_close_time__lte=leaderboard.finalize_time,
            question__resolution_set_time__lte=leaderboard.finalize_time,
        ).prefetch_related("question")
    scores = list(archived_scores)

    # Create a set of (question_id, aggregation_method) pairs from archived_scores
    archived_pairs = {
        (archived_score.question_id, archived_score.aggregation_method)
        for archived_score in archived_scores
    }

    # Iterate over calculated_scores and append scores not in archived_pairs
    for score in calculated_scores:
        if (score.question_id, score.aggregation_method) not in archived_pairs:
            scores.append(score)
    scores = apply_leaderboard_horizon(scores, leaderboard, user_ids={user.id})
    if "global" in leaderboard.score_type:
        # There are so many questions in global leaderboards that we don't
        # need to make unpopulated contributions for questions that have not
        # been resolved.
        scores = [s for s in scores if s.coverage > 0]
    scores = sorted(
        scores, key=lambda s: s.score if s.score is not None else 0, reverse=True
    )
    # User has scores on some questions
    contributions = [
        Contribution(
            score=s.score,
            coverage=s.coverage,
            question=s.question,
            post=s.question.get_post(),
        )
        for s in scores
    ]
    # add unpopulated contributions for other questions
    scored_question = {score.question for score in scores}
    horizon_start = get_leaderboard_horizon_start(leaderboard)
    base_score_type = LeaderboardScoreTypes.get_base_score(leaderboard.score_type)
    live_clipped_ids: set[int] = set()
    if with_live_coverage and horizon_start:
        # Same rule as apply_leaderboard_horizon: no clipping for questions
        # with archived scores of the score type.
        clip_candidates = {
            question.id: base_score_type or question.default_score_type
            for question in questions
            if question not in scored_question
            and question_needs_clipping(question, horizon_start)
        }
        archived = get_archived_question_score_types(clip_candidates)
        live_clipped_ids = {
            question_id
            for question_id, score_type in clip_candidates.items()
            if (question_id, score_type) not in archived
        }
    if leaderboard.score_type in [
        LeaderboardScoreTypes.PEER_TOURNAMENT,
        LeaderboardScoreTypes.DEFAULT,
        LeaderboardScoreTypes.SPOT_PEER_TOURNAMENT,
        LeaderboardScoreTypes.SPOT_BASELINE_TOURNAMENT,
        LeaderboardScoreTypes.RELATIVE_LEGACY_TOURNAMENT,
        LeaderboardScoreTypes.MANUAL,
    ]:
        for question in questions:
            if question not in scored_question:
                coverage = None
                if with_live_coverage:
                    # coverage is added for questions that the user has predicted
                    forecast_horizon_start = question.open_time.timestamp()
                    if question.id in live_clipped_ids:
                        forecast_horizon_start = horizon_start.timestamp()
                    forecast_horizon_end = question.scheduled_close_time.timestamp()
                    now = timezone.now().timestamp()
                    covered = 0
                    user_forecasts = user_question_forecasts_map.get(question.id, [])
                    for forecast in user_forecasts:
                        forecast_start = max(
                            forecast.start_time.timestamp(), forecast_horizon_start
                        )
                        forecast_end = min(
                            (
                                forecast.end_time or question.scheduled_close_time
                            ).timestamp(),
                            forecast_horizon_end,
                            now,
                        )
                        covered += max(0, forecast_end - forecast_start)
                    coverage = covered / (forecast_horizon_end - forecast_horizon_start)

                contribution = Contribution(
                    score=None,
                    coverage=coverage or None,
                    question=question,
                    post=question.get_post(),
                )
                contributions.append(contribution)

    contributions = sorted(
        contributions,
        key=lambda c: (
            bool(c.score),
            c.score or 0,
            bool(c.coverage),
            -c.question.open_time.timestamp(),
        ),
        reverse=True,
    )

    return contributions


def _compute_metaculus_stats() -> dict:
    aggregation_method = AggregationMethod.RECENCY_WEIGHTED

    # TODO: support archived scores
    score_qs = Score.objects.filter(
        question__post__default_project__default_permission__isnull=False,
        score_type=ScoreTypes.BASELINE,
    )
    score_qs = score_qs.filter(aggregation_method=aggregation_method)

    scores = generate_question_scores(score_qs)
    data = {}
    data.update(
        get_score_scatter_plot_data(
            scores=scores, aggregation_method=aggregation_method
        )
    )
    data.update(
        get_score_histogram_data(scores=scores, aggregation_method=aggregation_method)
    )
    data.update(
        get_calibration_curve_data(
            aggregation_method=aggregation_method, chunk_size=10_000
        )
    )
    data.update(
        get_forecasting_stats_data(scores=scores, aggregation_method=aggregation_method)
    )

    return data


@cached_singleton(timeout=60 * 60 * 24)
def get_cached_metaculus_stats() -> dict:
    return _compute_metaculus_stats()
