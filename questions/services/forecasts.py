import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone as dt_timezone
from itertools import chain
from typing import cast, Iterable, Literal

import sentry_sdk
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import (
    BigIntegerField,
    Count,
    Exists,
    F,
    Func,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
)
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from notifications.constants import MailingTags
from posts.models import Post, PostUserSnapshot, PostSubscription
from posts.services.common import get_post_permission_for_user
from posts.services.subscriptions import (
    create_subscription_cp_change,
    create_subscription,
)
from posts.tasks import run_on_post_forecast
from projects.models import Project
from projects.permissions import ObjectPermission
from questions.services.exceptions import ForecastUnavailableError
from questions.services.multiple_choice_handlers import get_all_options_from_history
from scoring.models import Score
from users.constants import ApiForecastingAccess
from users.models import User
from utils.cache import cache_per_object
from utils.frontend import build_frontend_url
from utils.the_math.aggregations import (
    METHODS_ALWAYS_INCLUDING_BOTS,
    get_aggregation_history,
)
from .aggregate_cache import bump_version, get_cached_aggregated_forecasts
from .common import get_questions_cutoff
from ..cache import average_coverage_cache_key
from ..constants import QuestionStatus
from ..models import (
    QUESTION_CONTINUOUS_TYPES,
    Question,
    Forecast,
    AggregateForecast,
    UserForecastNotification,
)
from ..types import SHADOW_AGGREGATION_METHODS, AggregationMethod

logger = logging.getLogger(__name__)


def check_forecasting_api_access(user: User) -> None:
    """
    Enforce API forecasting access for API-sourced forecasts.

    Bots and accounts with ENABLED access pass. A human account's first blocked
    attempt flips it from DISABLED to PENDING, which surfaces the in-app
    confirmation prompt on the account settings page.
    """
    if user.api_forecasting_access == ApiForecastingAccess.ENABLED:
        return

    # First blocked attempt from a human account: surface the in-app prompt.
    if user.api_forecasting_access == ApiForecastingAccess.DISABLED:
        user.api_forecasting_access = ApiForecastingAccess.PENDING
        user.save(update_fields=["api_forecasting_access"])

    settings_url = build_frontend_url(
        "/accounts/settings/account/#api-forecasting-access"
    )
    raise PermissionDenied(
        {
            "detail": (
                "API forecasting is not enabled for this account. To enable it, "
                f"confirm how this account is used at {settings_url}. If these "
                "forecasts are produced by a bot or automated system, use a "
                "dedicated bot account instead."
            ),
            "code": "api_forecasting_not_enabled",
        }
    )


def lock_user_forecasts(user: User) -> None:
    """
    Makes changes to the user's forecasts run one at a time until the transaction
    ends. One lock covers all questions, so there is no lock order to follow.
    `no_key` lets inserts that reference the user, such as comments, go through
    meanwhile.
    """
    User.objects.select_for_update(no_key=True).values_list("pk").get(pk=user.pk)


@transaction.atomic
def create_forecast(
    *,
    question: Question,
    user: User,
    continuous_cdf: list[float] | None = None,
    probability_yes: float | None = None,
    probability_yes_per_category: list[float | None] | None = None,
    distribution_input: dict | None = None,
    end_time: datetime | None = None,
    source: Forecast.SourceChoices | Literal[""] | None = None,
    **kwargs,
):
    lock_user_forecasts(user)
    # Read after the lock, so it's later than any forecast saved while waiting
    now = timezone.now()
    post = question.get_post()
    source = source or ""

    # delete all future-dated predictions, as this one will override them
    Forecast.all_objects.filter(
        question=question, author=user, start_time__gt=now
    ).delete()

    # if the forecast to be created is for a multiple choice question during a grace
    # period, we need to agument the forecast accordingly (possibly preregister)
    if question.type == Question.QuestionType.MULTIPLE_CHOICE:
        if not probability_yes_per_category:
            raise ValueError("probability_yes_per_category required for MC questions")
        options_history = question.options_history
        if options_history and len(options_history) > 1:
            period_end = datetime.fromisoformat(options_history[-1][0]).replace(
                tzinfo=dt_timezone.utc
            )
            if period_end > now:
                all_options = get_all_options_from_history(question.options_history)
                prior_options = options_history[-2][1]
                if end_time is None or end_time > period_end:
                    # create a pre-registration for the given forecast
                    Forecast.objects.create(
                        question=question,
                        author=user,
                        start_time=period_end,
                        end_time=end_time,
                        probability_yes_per_category=probability_yes_per_category,
                        post=post,
                        source=Forecast.SourceChoices.AUTOMATIC,
                        **kwargs,
                    )
                    end_time = period_end

                prior_pmf: list[float | None] = [None] * len(all_options)
                for i, (option, value) in enumerate(
                    zip(all_options, probability_yes_per_category)
                ):
                    if value is None:
                        continue
                    if option in prior_options:
                        prior_pmf[i] = (prior_pmf[i] or 0.0) + value
                    else:
                        prior_pmf[-1] = (prior_pmf[-1] or 0.0) + value
                probability_yes_per_category = prior_pmf

    forecast = Forecast.objects.create(
        question=question,
        author=user,
        start_time=now,
        end_time=end_time,
        continuous_cdf=continuous_cdf,
        probability_yes=probability_yes,
        probability_yes_per_category=probability_yes_per_category,
        distribution_input=(
            distribution_input if question.type in QUESTION_CONTINUOUS_TYPES else None
        ),
        post=post,
        source=source,
        **kwargs,
    )
    # tidy up all forecasts
    # go backwards through time and make sure end_time isn't none for any forecast other
    # than the last one, and there aren't any invalid end_times
    user_forecasts = list(
        Forecast.all_objects.filter(
            question=question,
            author=user,
        )
        .only("start_time", "end_time")
        .order_by("-start_time")
    )
    if len(user_forecasts) > 1:
        next_forecast = user_forecasts[0]
        for previous_forecast in user_forecasts[1:]:
            if (
                previous_forecast.end_time is None
                or previous_forecast.end_time > next_forecast.start_time
            ):
                previous_forecast.end_time = next_forecast.start_time
                previous_forecast.save()
            next_forecast = previous_forecast

    return forecast


def after_forecast_actions(question: Question, user: User):
    post = question.get_post()

    # Update cache
    PostUserSnapshot.update_last_forecast_date(post, user)

    # Auto-subscribe user to CP changes
    if (
        MailingTags.FORECASTED_CP_CHANGE not in user.unsubscribed_mailing_tags
        and not post.subscriptions.filter(
            user=user,
            type=PostSubscription.SubscriptionType.CP_CHANGE,
            is_global=True,
        ).exists()
    ):
        create_subscription_cp_change(
            user=user, post=post, cp_change_threshold=0.1, is_global=True
        )

    # Run async tasks once the surrounding transaction commits, so a later
    # rollback can't leave workers rebuilding aggregates for rolled-back forecasts.
    from questions.tasks import run_build_question_forecasts

    from questions.tasks import queue_shadow_aggregations

    if counts_toward_aggregates(question, user):
        transaction.on_commit(lambda: run_build_question_forecasts.send(question.id))
    elif any(
        counts_toward_aggregates(question, user, method)
        for method in SHADOW_AGGREGATION_METHODS
    ):
        # This runs in a web process, so the worker checks the kill switch
        transaction.on_commit(
            lambda: queue_shadow_aggregations(question.id, check_enabled=False)
        )


def counts_toward_aggregates(
    question: Question, user: User, method: AggregationMethod | None = None
) -> bool:
    """Whether the user's forecasts are part of the question's stored `method`
    aggregate (default: its default one), mirroring get_aggregation_history's
    default filtering. Forecasts that aren't can't change it, so they don't
    trigger a rebuild."""
    method = method or question.default_aggregation_method
    if user.exclude_from_aggregations:
        return False
    if user.is_bot:
        return user.is_primary_bot and (
            question.include_bots_in_aggregates
            or method in METHODS_ALWAYS_INCLUDING_BOTS
        )
    return True


def create_forecast_bulk(
    *,
    user: User | None = None,
    forecasts: list[dict] | None = None,
    source: Forecast.SourceChoices | None = None,
):
    # API-sourced forecasts are gated: bots and accounts with ENABLED access
    # pass; a non-bot account's first blocked attempt is flipped to PENDING.
    if source == Forecast.SourceChoices.API:
        check_forecasting_api_access(user)

    posts = set()

    for forecast in forecasts:
        question = forecast.pop("question")
        post = question.get_post()
        posts.add(post)

        # Keeps the lock from create_forecast until the notification and the
        # subscription are saved
        with transaction.atomic():
            forecast = create_forecast(
                question=question, user=user, source=source, **forecast
            )
            update_forecast_notification(forecast=forecast, created=True)
            after_forecast_actions(question, user)

    # Update counters
    for post in posts:
        # There may be situations where async jobs from `create_forecast` complete after
        # `run_on_post_forecast` is triggered. To maintain the correct sequence of execution,
        # we need to ensure that `run_on_post_forecast` runs only after all forecasts have been processed.
        #
        # As a temporary solution, we introduce a 10-second delay before execution
        # to ensure all forecasts are processed.
        transaction.on_commit(
            lambda post_id=post.id: run_on_post_forecast.send_with_options(
                args=(post_id,), delay=10_000
            )
        )


@transaction.atomic
def withdraw_forecast_bulk(user: User = None, withdrawals: list[dict] = None):
    lock_user_forecasts(user)
    now = timezone.now()
    posts = set()

    for withdrawal in withdrawals:
        question = cast(Question, withdrawal["question"])
        post = question.get_post()

        # The newest forecast may have started after the requested time, and it
        # can't end before it starts
        withdraw_at = max(withdrawal["withdraw_at"], now)

        # withdraw standing prediction at withdraw_at time, and delete any
        # forecasts set after that time (this is to future proof from
        # preregistering forecasts)
        user_forecasts = question.user_forecasts.filter(
            Q(end_time__isnull=True) | Q(end_time__gt=withdraw_at),
            author=user,
        ).order_by("start_time")

        # Skip questions where the user has no active forecast at withdraw_at.
        # This allows bulk "withdraw all" requests to succeed even when some
        # questions in a group have no forecast from the user (e.g. resolved
        # questions the user never forecasted on).
        if not user_forecasts.exists():
            continue

        posts.add(post)

        forecast_to_terminate = user_forecasts.first()
        forecast_to_terminate.end_time = withdraw_at
        forecast_to_terminate.save()
        forecasts_to_delete = user_forecasts.exclude(pk=forecast_to_terminate.pk)
        update_forecast_notification(forecast=forecast_to_terminate, created=False)
        forecasts_to_delete.delete()

        after_forecast_actions(question, user)

        # remove global subscriptions
        PostSubscription.objects.filter(
            user=user,
            post=post,
            type=PostSubscription.SubscriptionType.CP_CHANGE,
            is_global=True,
        ).delete()

    for post in posts:
        # There may be situations where async jobs from `create_forecast` complete after
        # `run_on_post_forecast` is triggered. To maintain the correct sequence of execution,
        # we need to ensure that `run_on_post_forecast` runs only after all forecasts have been processed.
        #
        # As a temporary solution, we introduce a 10-second delay before execution
        # to ensure all forecasts are processed.
        transaction.on_commit(
            lambda post_id=post.id: run_on_post_forecast.send_with_options(
                args=(post_id,), delay=10_000
            )
        )


def update_forecast_notification(
    forecast: Forecast,
    created: bool,
):
    """
    Creates or deletes UserForecastNotification objects based on forecast lifecycle.

    When created=True: Creates/updates notification if forecast has future end_time
    When created=False: Deletes existing notification for user/question pair
    """

    user = forecast.author
    question = forecast.question

    # Delete existing notification
    UserForecastNotification.objects.filter(user=user, question=question).delete()

    if created:
        # Calculate total lifetime of the forecast
        start_time = forecast.start_time
        end_time = (
            forecast.end_time or start_time
        )  # If end_time is None, same case as duration 0 -> no notification
        total_lifetime = end_time - start_time

        skip_notification = (
            forecast.end_time is not None
            and question.scheduled_close_time is not None
            and forecast.end_time >= question.scheduled_close_time
        ) or total_lifetime < timedelta(hours=8)

        if not skip_notification:
            # Determine trigger time based on lifetime
            if total_lifetime > timedelta(weeks=3):
                # If lifetime > 3 weeks, trigger 1 week before end
                trigger_time = end_time - timedelta(weeks=1)
            else:
                # Otherwise, trigger 1 day before end
                trigger_time = end_time - timedelta(days=1)

            # Create or update the notification
            UserForecastNotification.objects.update_or_create(
                user=user,
                question=question,
                defaults={
                    "trigger_time": trigger_time,
                    "email_sent": False,
                    "forecast": forecast,
                },
            )

    if created and user.automatically_follow_on_predict:
        post = question.post
        existing_subscription = post.subscriptions.filter(user=user).exclude(
            is_global=True
        )
        if (
            user.follow_notify_cp_change_threshold
            and not existing_subscription.filter(
                type=PostSubscription.SubscriptionType.CP_CHANGE
            ).exists()
        ):
            try:
                with transaction.atomic():
                    create_subscription(
                        subscription_type=PostSubscription.SubscriptionType.CP_CHANGE,
                        user=user,
                        post=post,
                        cp_change_threshold=user.follow_notify_cp_change_threshold,
                    )
            except IntegrityError:
                pass
        if (
            user.follow_notify_comments_frequency
            and not existing_subscription.filter(
                type=PostSubscription.SubscriptionType.NEW_COMMENTS
            ).exists()
        ):
            try:
                with transaction.atomic():
                    create_subscription(
                        subscription_type=PostSubscription.SubscriptionType.NEW_COMMENTS,
                        user=user,
                        post=post,
                        comments_frequency=user.follow_notify_comments_frequency,
                    )
            except IntegrityError:
                pass
        if (
            user.follow_notify_milestone_step
            and not existing_subscription.filter(
                type=PostSubscription.SubscriptionType.MILESTONE
            ).exists()
        ):
            try:
                with transaction.atomic():
                    create_subscription(
                        subscription_type=PostSubscription.SubscriptionType.MILESTONE,
                        user=user,
                        post=post,
                        milestone_step=user.follow_notify_milestone_step,
                    )
            except IntegrityError:
                pass
        if (
            user.follow_notify_on_status_change
            and not existing_subscription.filter(
                type=PostSubscription.SubscriptionType.STATUS_CHANGE
            ).exists()
        ):
            try:
                with transaction.atomic():
                    create_subscription(
                        subscription_type=PostSubscription.SubscriptionType.STATUS_CHANGE,
                        user=user,
                        post=post,
                    )
            except IntegrityError:
                pass


def get_last_aggregated_forecasts_for_questions(
    questions: Iterable[Question], aggregated_forecast_qs: QuerySet[AggregateForecast]
):
    # Return the most recent started forecast per (question, method), regardless of
    # whether it is still live. Closed/resolved questions keep their final CP this way,
    # and — crucially — this row is fully loaded, so serializing it with full=True does
    # not trigger a deferred-field reload against the (heavy, deferred) CP history.
    # One index probe per (question, method) instead of sorting every history row
    now = timezone.now()
    newest_ids = [
        Subquery(
            AggregateForecast.objects.filter(
                question_id=OuterRef("pk"), method=method, start_time__lte=now
            )
            .order_by("-start_time")
            .values("id")[:1]
        )
        for method in AggregationMethod
    ]
    latest_ids = (
        Question.objects.filter(pk__in=[question.pk for question in questions])
        .annotate(
            latest_id=Func(
                *newest_ids,
                template="unnest(ARRAY[%(expressions)s])",
                output_field=BigIntegerField(),
            )
        )
        .values("latest_id")
    )

    return aggregated_forecast_qs.filter(id__in=latest_ids).order_by(
        "question_id", "method", "-start_time"
    )


@sentry_sdk.trace
def fetch_aggregated_forecasts_for_questions(
    questions: Iterable[Question],
    group_cutoff: int = None,
    aggregated_forecast_qs: QuerySet[AggregateForecast] | None = None,
    include_cp_history: bool = False,
):
    """
    Extracts aggregated forecasts for the given questions.

    @param questions: questions to generate forecasts for
    @param group_cutoff: generated forecasts for the top first N questions of the group
    @param aggregated_forecast_qs: Optional initial AggregateForecast queryset
    """

    # Copy questions list
    questions = list(questions)
    question_map = {q.pk: q for q in questions}
    if aggregated_forecast_qs is None:
        aggregated_forecast_qs = AggregateForecast.objects.exclude_shadow_aggregations()

    aggregated_forecasts = set(
        get_last_aggregated_forecasts_for_questions(questions, aggregated_forecast_qs)
    )

    if include_cp_history:
        questions_to_fetch = get_questions_cutoff(questions, group_cutoff=group_cutoff)
        # Fetch full aggregation history with lightweight objects
        aggregated_forecasts |= set(
            aggregated_forecast_qs.filter(question__in=questions_to_fetch)
            .filter(start_time__lte=timezone.now())
            .exclude(pk__in=[x.id for x in aggregated_forecasts])
            .defer("forecast_values", "histogram", "means")
        )

    forecasts_by_question = defaultdict(list)
    for forecast in sorted(aggregated_forecasts, key=lambda f: f.start_time):
        forecasts_by_question[question_map[forecast.question_id]].append(forecast)

    return forecasts_by_question


@sentry_sdk.trace
def get_aggregated_forecasts_for_questions(
    questions: Iterable[Question],
    group_cutoff: int = None,
    aggregated_forecast_qs: QuerySet[AggregateForecast] | None = None,
    include_cp_history: bool = False,
):
    questions = list(questions)
    # Cache keys don't encode the queryset
    if aggregated_forecast_qs is None and settings.AGGREGATE_CACHE_ENABLED:
        try:
            return get_cached_aggregated_forecasts(
                fetch_aggregated_forecasts_for_questions,
                questions,
                group_cutoff=group_cutoff,
                include_cp_history=include_cp_history,
            )
        except Exception:
            logger.exception("Aggregate forecasts cache failed")

    return fetch_aggregated_forecasts_for_questions(
        questions, group_cutoff, aggregated_forecast_qs, include_cp_history
    )


def get_user_last_forecasts_map(
    questions: Iterable[Question], user: User
) -> dict[Question, Forecast]:
    qs = Forecast.objects.filter(
        author=user,
        question__in=questions,
        id=Subquery(
            Forecast.objects.filter(
                author=user,
                question_id=OuterRef("question_id"),
            )
            .order_by("-start_time", "-id")
            .values("id")[:1]
        ),
    )
    question_id_map = {x.question_id: x for x in qs}

    return {q: question_id_map.get(q.id) for q in questions}


def get_forecasts_per_user(question: Question) -> dict[int, int]:
    """
    Return a mapping of user_id -> number-of-forecasts for question,
    restricted to forecasts that were live during the question’s active period
    """
    qs = (
        Forecast.objects.filter(question=question)
        .filter_within_question_period()
        .values("author_id")
        .annotate(ct=Count("id"))
    )

    return {row["author_id"]: row["ct"] for row in qs}


@cache_per_object(average_coverage_cache_key, timeout=60 * 60 * 24)
def get_average_coverage_for_questions(
    questions: Iterable[Question],
) -> dict[Question, float]:
    """
    Calculate the average coverage for each question based on scores
    from non-bot users with the question's default score type.
    """

    questions_list = list(q for q in questions if q.status == QuestionStatus.RESOLVED)

    scores_data = (
        Score.objects.filter(
            question_id__in=[q.id for q in questions_list],
            score_type=F("question__default_score_type"),
            user__isnull=False,
        )
        .filter(Q(user__is_bot=False) | Q(question__include_bots_in_aggregates=True))
        .values_list("question_id", "coverage")
    )

    # Group scores by question_id for efficient filtering
    coverage_map: dict[int, list[float]] = defaultdict(list)
    for q_id, coverage in scores_data:
        coverage_map[q_id].append(coverage)

    # Calculate averages
    avg_coverage_map: dict[Question, float] = {}

    for question in questions_list:
        coverages = coverage_map.get(question.id, [])

        if len(coverages) > 0:
            avg_coverage_map[question] = sum(coverages) / len(coverages)

    return avg_coverage_map


@sentry_sdk.trace
def build_question_forecasts(
    question: Question,
    aggregation_method: AggregationMethod | None = None,
):
    """
    Builds the AggregateForecasts for a question
    Stores them in the database
    """
    aggregation_method = aggregation_method or question.default_aggregation_method
    aggregation_history = get_aggregation_history(
        question,
        aggregation_methods=[aggregation_method],
        minimize=True,
        include_bots=None,
        include_stats=True,
    )[aggregation_method]

    with transaction.atomic():
        # overwrite old history with new history, minimizing the amount deleted and created
        previous_ids = list(
            question.aggregate_forecasts.filter(method=aggregation_method)
            .order_by("start_time")
            .values_list("id", flat=True)
        )
        to_overwrite, to_delete = (
            previous_ids[: len(aggregation_history)],
            previous_ids[len(aggregation_history) :],
        )
        overwriters, to_create = (
            aggregation_history[: len(to_overwrite)],
            aggregation_history[len(to_overwrite) :],
        )
        for new, old_id in zip(overwriters, to_overwrite):
            new.id = old_id
        fields = [
            field.name
            for field in AggregateForecast._meta.get_fields()
            if not field.primary_key
        ]
        AggregateForecast.objects.bulk_update(overwriters, fields, batch_size=50)
        AggregateForecast.objects.filter(id__in=to_delete).delete()
        AggregateForecast.objects.bulk_create(to_create, batch_size=50)
        # Only staff read a shadow method that isn't the default, and they bypass
        # the cache
        if (
            aggregation_method not in SHADOW_AGGREGATION_METHODS
            or aggregation_method == question.default_aggregation_method
        ):
            bump_version(question.id)


def rebuild_question_aggregations(question: Question):
    """
    Rebuilds the default aggregation inline and queues the shadow ones, for
    callers that change forecasts without going through run_build_question_forecasts
    """
    build_question_forecasts(question)

    from questions.tasks import queue_shadow_aggregations

    # This can run in a web process, so the worker checks the kill switch
    transaction.on_commit(
        lambda: queue_shadow_aggregations(question.id, check_enabled=False)
    )


def get_projects_without_forecasts(user: User, question_ids: list[int]) -> list[int]:
    """
    IDs of the questions' tournaments, question series, indexes and communities
    where the user has never forecasted. Always empty for bots.
    """
    if user.is_bot:
        return []

    project_ids = set(
        chain.from_iterable(
            Question.objects.filter(pk__in=question_ids).values_list(
                "post__default_project_id", "post__projects"
            )
        )
    )
    forecasted = PostUserSnapshot.objects.filter(
        user=user, last_forecast_date__isnull=False
    )

    return list(
        Project.objects.filter_permission(user=user)
        .filter(
            # An OR here would scan every post the user has forecasted
            ~Exists(forecasted.filter(post__default_project=OuterRef("pk"))),
            ~Exists(forecasted.filter(post__projects=OuterRef("pk"))),
            pk__in=project_ids,
            type__in=(
                Project.ProjectTypes.COMMUNITY,
                Project.ProjectTypes.TOURNAMENT,
                Project.ProjectTypes.QUESTION_SERIES,
                Project.ProjectTypes.INDEX,
            ),
        )
        .values_list("pk", flat=True)
    )


def validate_and_create_forecasts(
    *,
    user: User,
    validated_data: list[dict],
    source: Forecast.SourceChoices,
) -> None:
    """
    Guard checks + bulk creation shared by the forecast endpoint and the
    `forecast` gated action. `validated_data` is
    ForecastWriteSerializer(many=True).validated_data.
    Raises ForecastUnavailableError (question closed / not open yet),
    DRF ValidationError (unknown question), PermissionDenied (no access).
    """
    now = timezone.now()

    questions = Question.objects.filter(
        pk__in=[f["question"] for f in validated_data]
    ).select_related("post")
    questions_map: dict[int, Question] = {q.pk: q for q in questions}

    for forecast in validated_data:
        question = questions_map.get(forecast["question"])

        if not question:
            raise ValidationError(f"Wrong question id {forecast['question']}")

        forecast["question"] = question  # used in create_forecast_bulk

        permission = get_post_permission_for_user(question.get_post(), user=user)
        ObjectPermission.can_forecast(permission, raise_exception=True)

        if (
            question.post.curation_status != Post.CurationStatus.APPROVED
            or not question.open_time
        ):
            raise ForecastUnavailableError(
                f"Question {question.id} is not scheduled for forecasting yet !"
            )

        # A resolved question is closed, whatever its close time
        if (
            question.resolution
            or question.scheduled_close_time < now
            or (question.actual_close_time and question.actual_close_time < now)
        ):
            raise ForecastUnavailableError(
                f"Question {question.id} is already closed to forecasting !"
            )

    create_forecast_bulk(user=user, forecasts=validated_data, source=source)
