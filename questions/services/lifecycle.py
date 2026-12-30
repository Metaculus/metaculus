import logging
from datetime import datetime

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from notifications.services import delete_scheduled_question_resolution_notifications
from posts.models import Post
from posts.services.subscriptions import notify_post_status_change
from projects.services.cache import invalidate_projects_questions_count_cache
from questions.constants import UnsuccessfulResolutionType
from questions.models import Question, Conditional, UserForecastNotification
from scoring.constants import ScoreTypes
from scoring.reputations import question_counts_toward_reputation
from scoring.score_math import get_resolution_range
from scoring.utils import score_question
from .common import update_leaderboards_for_question
from .forecasts import rebuild_question_aggregations

logger = logging.getLogger(__name__)


def score_resolved_question(
    question: Question,
    resolution: str | None,
    previous_resolve_time: datetime | None = None,
):
    """
    The scoring work that follows a change to a question's resolution. Shared by
    the live (in request) and the background paths, and by unresolution, which
    passes `resolution=None` to unset the scores. `previous_resolve_time` is the
    question's actual_resolve_time before the change, where its old scores sit in
    reputation.
    """

    score_types = [
        ScoreTypes.BASELINE,
        ScoreTypes.PEER,
        ScoreTypes.RELATIVE_LEGACY,
    ]
    spot_scoring_time = question.get_spot_scoring_time()
    if spot_scoring_time:
        score_types.append(ScoreTypes.SPOT_PEER)
        score_types.append(ScoreTypes.SPOT_BASELINE)

    score_question(
        question,
        resolution,
        spot_scoring_time=spot_scoring_time,
        score_types=score_types,
    )
    update_leaderboards_for_question(question)
    rebuild_question_aggregations(question)

    queue_reputation_refresh(question, previous_resolve_time)


def queue_reputation_refresh(
    question: Question, previous_resolve_time: datetime | None
):
    """Queues bringing reputations up to date once `question`'s new scores are
    committed. Every path that rescores a question needs this. For a rescore
    that doesn't change the resolve time, `previous_resolve_time` is the current
    one."""
    if not question_counts_toward_reputation(question):
        return
    from scoring.tasks import run_refresh_reputations_for_question

    transaction.on_commit(
        lambda: run_refresh_reputations_for_question.send(
            question.id,
            previous_resolve_time.isoformat() if previous_resolve_time else None,
        )
    )


def handle_question_open(question: Question):
    """
    A specific handler is triggered once it's opened
    """

    post = question.get_post()

    # Handle post subscriptions. Tournament / project follower notifications
    # fire earlier (at publish time) and are handled by the cron job.
    notify_post_status_change(post, Post.PostStatusChange.OPEN, question=question)


@transaction.atomic()
def handle_cp_revealed(question: Question):
    """
    A specific handler is triggered once the community prediction is revealed
    """

    # Handle post subscriptions
    notify_post_status_change(
        question.post, Post.PostStatusChange.CP_REVEALED, question=question
    )


def close_question(question: Question, actual_close_time: datetime | None = None):
    now = timezone.now()
    question.actual_close_time = min(
        question.actual_close_time or now,
        actual_close_time or now,
        question.scheduled_close_time,
        question.actual_resolve_time or now,
    )
    question.save()

    post = question.get_post()
    # This method automatically sets post closure
    # Based on child questions
    post.update_pseudo_materialized_fields()
    from posts.services.common import update_global_leaderboard_tags

    update_global_leaderboard_tags(post)
    post.save()

    # Cancel notifications which have a trigger time after the new actual_close_time
    # or for forecasts with an end_time after the new actual_close_time
    UserForecastNotification.objects.filter(question=question).filter(
        Q(trigger_time__gt=question.actual_close_time)
        | Q(forecast__end_time__gt=question.actual_close_time)
    ).delete()


@transaction.atomic()
def resolve_question(
    question: Question,
    resolution: str,
    actual_resolve_time: datetime,
    score_as_task: bool = True,
    resolution_lower_bound: str | None = None,
    resolution_upper_bound: str | None = None,
):
    """
    By default scoring and notifications are handed to a background task, the
    way resolution has always worked. `score_as_task=False` scores inside this
    transaction instead, so a failure or a timeout undoes the resolution.

    Conditional branches resolved along the way always score in the background.

    The resolution bounds (see Question.resolution_lower_bound) must already be
    validated against `resolution`.
    """

    if question.open_time and question.open_time > actual_resolve_time:
        raise ValidationError("Can't resolve a question before its open date")

    previous_resolve_time = question.actual_resolve_time
    question.resolution = resolution
    question.resolution_lower_bound = resolution_lower_bound
    question.resolution_upper_bound = resolution_upper_bound
    try:
        # fail before saving, not later in (possibly background) scoring
        get_resolution_range(question)
    except ValueError:
        logger.exception("Invalid resolution bounds")
        raise ValidationError(
            "Resolution bounds must satisfy range_min <= lower < upper <= "
            "range_max, with a nonzero width on the question's scale."
        )
    question.resolution_set_time = timezone.now()
    question.actual_resolve_time = actual_resolve_time
    question.actual_close_time = min(actual_resolve_time, question.scheduled_close_time)
    question.save()

    # deal with related conditionals
    conditional: Conditional
    for conditional in [
        *question.conditional_conditions.all(),
        *question.conditional_children.all(),
    ]:
        condition = conditional.condition
        child = conditional.condition_child
        if question == condition:
            # handle annulment
            if question.resolution in [
                UnsuccessfulResolutionType.ANNULLED,
                UnsuccessfulResolutionType.AMBIGUOUS,
            ]:
                resolve_question(
                    conditional.question_no,
                    UnsuccessfulResolutionType.ANNULLED,
                    actual_resolve_time,
                )
                resolve_question(
                    conditional.question_yes,
                    UnsuccessfulResolutionType.ANNULLED,
                    actual_resolve_time,
                )
            if child.resolution is None:
                if question.resolution == "yes":
                    resolve_question(
                        conditional.question_no,
                        UnsuccessfulResolutionType.ANNULLED,
                        actual_resolve_time,
                    )
                    close_question(
                        conditional.question_yes,
                        actual_close_time=question.actual_close_time,
                    )
                if question.resolution == "no":
                    resolve_question(
                        conditional.question_yes,
                        UnsuccessfulResolutionType.ANNULLED,
                        actual_resolve_time,
                    )
                    close_question(
                        conditional.question_no,
                        actual_close_time=question.actual_close_time,
                    )
            # if the child is already successfully resolved,
            # we resolve the active branch and annull the other
            if child.resolution not in [
                None,
                UnsuccessfulResolutionType.ANNULLED,
                UnsuccessfulResolutionType.AMBIGUOUS,
            ]:
                if question.resolution == "yes":
                    resolve_question(
                        conditional.question_yes,
                        child.resolution,
                        conditional.question_yes.scheduled_close_time,
                        resolution_lower_bound=child.resolution_lower_bound,
                        resolution_upper_bound=child.resolution_upper_bound,
                    )
                    resolve_question(
                        conditional.question_no,
                        UnsuccessfulResolutionType.ANNULLED,
                        conditional.question_no.scheduled_close_time,
                    )
                if question.resolution == "no":
                    resolve_question(
                        conditional.question_no,
                        child.resolution,
                        conditional.question_no.scheduled_close_time,
                        resolution_lower_bound=child.resolution_lower_bound,
                        resolution_upper_bound=child.resolution_upper_bound,
                    )
                    resolve_question(
                        conditional.question_yes,
                        UnsuccessfulResolutionType.ANNULLED,
                        conditional.question_yes.scheduled_close_time,
                    )
        else:  # question == child
            # handle annulment / ambiguity
            if question.resolution in [
                UnsuccessfulResolutionType.ANNULLED,
                UnsuccessfulResolutionType.AMBIGUOUS,
            ]:
                resolve_question(
                    conditional.question_yes,
                    UnsuccessfulResolutionType.ANNULLED,
                    actual_resolve_time,
                )
                resolve_question(
                    conditional.question_no,
                    UnsuccessfulResolutionType.ANNULLED,
                    actual_resolve_time,
                )
            else:  # child is successfully resolved
                if condition.resolution is None:
                    # condition is not resolved
                    # both branches need to close
                    close_question(
                        conditional.question_no,
                        actual_close_time=question.actual_close_time,
                    )
                    close_question(
                        conditional.question_yes,
                        actual_close_time=question.actual_close_time,
                    )
                else:  # condition is already resolved,
                    # resolve the active branch
                    if condition.resolution == "yes":
                        resolve_question(
                            conditional.question_yes,
                            question.resolution,
                            conditional.question_yes.scheduled_close_time,
                            resolution_lower_bound=question.resolution_lower_bound,
                            resolution_upper_bound=question.resolution_upper_bound,
                        )
                    if condition.resolution == "no":
                        resolve_question(
                            conditional.question_no,
                            question.resolution,
                            conditional.question_no.scheduled_close_time,
                            resolution_lower_bound=question.resolution_lower_bound,
                            resolution_upper_bound=question.resolution_upper_bound,
                        )

    post = question.get_post()
    post.update_pseudo_materialized_fields()
    from posts.services.common import update_global_leaderboard_tags

    update_global_leaderboard_tags(post)
    post.save()

    # Invalidate project questions count cache since resolution affects visibility
    invalidate_projects_questions_count_cache(post.get_related_projects())

    if score_as_task:
        # Calculate scores + notify forecasters in the background
        from questions.tasks import resolve_question_and_send_notifications

        transaction.on_commit(
            lambda: resolve_question_and_send_notifications.send(
                question.id,
                previous_resolve_time.isoformat() if previous_resolve_time else None,
            )
        )
        return

    # Calculate scores here, so that a failure rolls the resolution back. A
    # request that outlives the server's own timeout rolls back the same way.
    try:
        score_resolved_question(question, question.resolution, previous_resolve_time)
    except Exception as exc:
        logger.exception("Scoring resolved question %s failed", question.id)
        raise APIException(
            "Failed to score the question, so the resolution was undone. "
            "Retry, or resolve again with asynchronous scoring."
        ) from exc

    # Notify forecasters in the background
    from questions.tasks import send_question_resolution_notifications

    transaction.on_commit(
        lambda: send_question_resolution_notifications.send(question.id)
    )


@transaction.atomic()
def unresolve_question(question: Question):
    previous_resolve_time = question.actual_resolve_time
    question.resolution = None
    question.resolution_lower_bound = None
    question.resolution_upper_bound = None
    question.resolution_set_time = None
    question.actual_resolve_time = None
    question.actual_close_time = (
        None
        if timezone.now() < question.scheduled_close_time
        else question.scheduled_close_time
    )
    question.save()

    # Delete already scheduled resolution notifications
    delete_scheduled_question_resolution_notifications(question)

    # Check if the question is part of any/all conditionals
    conditional: Conditional
    for conditional in [
        *question.conditional_conditions.all(),
        *question.conditional_children.all(),
    ]:
        condition = conditional.condition
        child = conditional.condition_child
        if question == condition:
            if child.resolution not in [
                UnsuccessfulResolutionType.ANNULLED,
                UnsuccessfulResolutionType.AMBIGUOUS,
            ]:
                # unresolve both branches (handles annulment / ambiguity automatically)
                unresolve_question(conditional.question_yes)
                unresolve_question(conditional.question_no)
            if child.resolution not in [
                None,
                UnsuccessfulResolutionType.ANNULLED,
                UnsuccessfulResolutionType.AMBIGUOUS,
            ]:
                # both branches should still be closed though
                close_question(
                    conditional.question_yes, actual_close_time=child.actual_close_time
                )
                close_question(
                    conditional.question_no, actual_close_time=child.actual_close_time
                )
        if question == child:
            if condition.resolution is None:
                # unresolve both branches (handles annulment / ambiguity automatically)
                unresolve_question(conditional.question_yes)
                unresolve_question(conditional.question_no)
            if condition.resolution == "yes":
                unresolve_question(conditional.question_yes)
                close_question(
                    conditional.question_yes,
                    actual_close_time=condition.actual_close_time,
                )
            if condition.resolution == "no":
                unresolve_question(conditional.question_no)
                close_question(
                    conditional.question_no,
                    actual_close_time=condition.actual_close_time,
                )

    post = question.get_post()
    post.update_pseudo_materialized_fields()
    from posts.services.common import update_global_leaderboard_tags

    update_global_leaderboard_tags(post)
    post.save()

    # TODO: set up unresolution notifications
    # None is the equivalent of unsetting scores
    score_resolved_question(question, None, previous_resolve_time)
