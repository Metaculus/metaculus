import logging
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone

import numpy as np
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from posts.models import Post
from questions.constants import UnsuccessfulResolutionType
from questions.models import (
    DEFAULT_INBOUND_OUTCOME_COUNT,
    MAX_INBOUND_OUTCOME_COUNT,
    QUESTION_CONTINUOUS_TYPES,
    AggregateForecast,
    Conditional,
    Forecast,
    GroupOfQuestions,
    Question,
)
from questions.serializers.aggregate_forecasts import serialize_question_aggregations
from questions.services.multiple_choice_handlers import get_all_options_from_history
from questions.types import (
    SHADOW_AGGREGATION_METHODS,
    OptionsHistoryType,
    QuestionMovement,
)
from users.models import User
from utils.middlewares import shows_shadow_aggregations
from utils.the_math.formulas import (
    get_scaled_quartiles_from_cdf,
    string_location_to_scaled_location,
    unscaled_location_to_scaled_location,
)
from utils.the_math.measures import (
    get_difference_display,
    percent_point_function,
    prediction_difference_for_sorting,
)

logger = logging.getLogger(__name__)


class QuestionSerializer(serializers.ModelSerializer):
    scaling = serializers.SerializerMethodField()
    actual_close_time = serializers.SerializerMethodField()
    resolution = serializers.SerializerMethodField()
    spot_scoring_time = serializers.SerializerMethodField()
    all_options_ever = serializers.SerializerMethodField()
    inbound_outcome_count = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = (
            "id",
            "title",
            "created_at",
            "open_time",
            "cp_reveal_time",
            "spot_scoring_time",
            "scheduled_resolve_time",
            "actual_resolve_time",
            "resolution_set_time",
            "scheduled_close_time",
            "actual_close_time",
            "type",
            # Multiple-choice Questions only
            "options",
            "all_options_ever",
            "options_history",
            "options_order",
            "group_variable",
            # Used for Group Of Questions to determine
            # whether question is eligible for forecasting
            "status",
            "possibilities",
            "resolution",
            "resolution_lower_bound",
            "resolution_upper_bound",
            "include_bots_in_aggregates",
            "question_weight",
            "default_score_type",
            "default_aggregation_method",
            "label",
            "unit",
            "open_upper_bound",
            "open_lower_bound",
            "inbound_outcome_count",
            "scaling",
            "group_rank",
        )

    def get_inbound_outcome_count(self, question: Question) -> int | None:
        if question.type in QUESTION_CONTINUOUS_TYPES:
            return question.get_inbound_outcome_count()

    def get_scaling(self, question: Question):
        continuous_range = None
        nominal_min = question.range_min
        nominal_max = question.range_max
        inbound_outcome_count = self.get_inbound_outcome_count(question)
        if question.type in QUESTION_CONTINUOUS_TYPES:

            def format_value(val):
                if val is None or question.type != Question.QuestionType.DATE:
                    return val
                return datetime.fromtimestamp(val, dt_timezone.utc)

            # locations where CDF is evaluated
            continuous_range = []
            for x in np.linspace(0, 1, inbound_outcome_count + 1):
                val = unscaled_location_to_scaled_location(x, question)
                continuous_range.append(format_value(val))
            if question.type == Question.QuestionType.DISCRETE:
                nominal_min = np.average(continuous_range[:2])
                nominal_max = np.average(continuous_range[-2:])
        return {
            "range_min": question.range_min,
            "range_max": question.range_max,
            "nominal_min": nominal_min,
            "nominal_max": nominal_max,
            "zero_point": question.zero_point,
            "open_upper_bound": question.open_upper_bound,
            "open_lower_bound": question.open_lower_bound,
            "inbound_outcome_count": inbound_outcome_count,
            "continuous_range": continuous_range,
        }

    def get_spot_scoring_time(self, question: Question):
        return question.get_spot_scoring_time()

    def get_actual_close_time(self, question: Question):
        if question.actual_close_time:
            return question.actual_close_time
        if question.actual_resolve_time:
            return min(question.scheduled_close_time, question.actual_resolve_time)
        return question.scheduled_close_time

    def get_all_options_ever(self, question: Question):
        if question.options_history:
            return get_all_options_from_history(question.options_history)

    def get_resolution(self, question: Question):
        resolution = question.resolution

        # The 'resolution' field is a nullable string that may become an empty string
        # during editing in the admin panel.
        # This workaround ensures it is set to null if it truly hasn't been resolved.
        if resolution == "":
            resolution = None

        return resolution


class QuestionWriteSerializer(serializers.ModelSerializer):
    open_time = serializers.DateTimeField(required=False, allow_null=True)
    cp_reveal_time = serializers.DateTimeField(required=False, allow_null=True)
    scheduled_close_time = serializers.DateTimeField(required=False, allow_null=True)
    scheduled_resolve_time = serializers.DateTimeField(required=False, allow_null=True)

    class Meta:
        model = Question
        fields = (
            "title",
            "description",
            "type",
            "possibilities",
            "include_bots_in_aggregates",
            "default_score_type",
            "default_aggregation_method",
            "question_weight",
            "range_max",
            "range_min",
            "zero_point",
            "open_upper_bound",
            "open_lower_bound",
            "inbound_outcome_count",
            "options",
            "options_order",
            "group_variable",
            "label",
            "resolution_criteria",
            "open_time",
            "cp_reveal_time",
            "scheduled_close_time",
            "scheduled_resolve_time",
            "unit",
            "fine_print",
            "group_rank",
        )
        extra_kwargs = {
            "inbound_outcome_count": {"max_value": MAX_INBOUND_OUTCOME_COUNT},
            "question_weight": {"min_value": 0, "max_value": 1},
        }

    def validate(self, data: dict):
        errors = []

        published_at = data.get("published_at")
        open_time = data.get("open_time")
        cp_reveal_time = data.get("cp_reveal_time")
        scheduled_close_time = data.get("scheduled_close_time")
        scheduled_resolve_time = data.get("scheduled_resolve_time")
        question_type = data.get("type")

        if published_at:
            if open_time and published_at > open_time:
                errors.append("Publish Time must not be after Open Time")
            if cp_reveal_time and published_at > cp_reveal_time:
                errors.append("Publish Time must not be after CP Reveal Time")
            if scheduled_close_time and published_at > scheduled_close_time:
                errors.append("Publish Time must not be after Closing Time")
            if scheduled_resolve_time and published_at > scheduled_resolve_time:
                errors.append("Publish Time must not be after Resolving Time")
        if open_time:
            if scheduled_close_time and open_time >= scheduled_close_time:
                errors.append("Open Time must be before Closing Time")
            if scheduled_resolve_time and open_time >= scheduled_resolve_time:
                errors.append("Open Time must be before Resolving Time")
        if cp_reveal_time:
            if scheduled_close_time and cp_reveal_time > scheduled_close_time:
                errors.append("CP Reveal Time must not be after Closing Time")
            if scheduled_resolve_time and cp_reveal_time > scheduled_resolve_time:
                errors.append("CP Reveal Time must not be after Resolving Time")

        if question_type == Question.QuestionType.MULTIPLE_CHOICE:
            if not data.get("options"):
                errors.append("Options are required for multiple choice questions")
        if question_type in QUESTION_CONTINUOUS_TYPES:
            if data.get("range_max") is None:
                errors.append("Range Max is required for continuous questions")
            if data.get("range_min") is None:
                errors.append("Range Min is required for continuous questions")
            inbound_outcome_count = data.get("inbound_outcome_count")
            if inbound_outcome_count is None:
                errors.append(
                    "Inbound Outcome Count is required for continuous questions "
                    f"(default: {DEFAULT_INBOUND_OUTCOME_COUNT})"
                )
            elif inbound_outcome_count < 1:
                errors.append("Inbound Outcome Count must be positive")

        if errors:
            raise serializers.ValidationError(errors)

        return data


class QuestionUpdateSerializer(QuestionWriteSerializer):
    id = serializers.IntegerField(required=False)

    class Meta(QuestionWriteSerializer.Meta):
        fields = QuestionWriteSerializer.Meta.fields + (
            "id",
            "open_time",
            "cp_reveal_time",
        )

    def validate(self, data: dict):
        data = super().validate(data)

        if qid := data.get("id"):
            question = Question.objects.get(id=qid)
            if data.get("options") != question.options:
                # if there are user forecasts, we can't update options this way
                if question.user_forecasts.exists():
                    raise ValidationError(
                        "Cannot update options through this endpoint while there are "
                        "user forecasts. "
                        "Instead, use /api/questions/update-mc-options/ or the UI on "
                        "the question detail page."
                    )

        return data

    # TODO: add validation for updating continuous question bounds


class ConditionalSerializer(serializers.ModelSerializer):
    """
    Contains basic info about conditional questions
    """

    class Meta:
        model = Conditional
        fields = ("id",)


class ConditionalWriteSerializer(serializers.ModelSerializer):
    condition_id = serializers.IntegerField()
    condition_child_id = serializers.IntegerField()

    class Meta:
        model = Conditional
        fields = ("condition_id", "condition_child_id")

    def _get_viewable_question(self, question_id: int) -> Question:
        question = Question.objects.filter(
            pk=question_id,
            post__in=Post.objects.filter_permission(user=self.context.get("user")),
        ).first()

        if not question:
            raise ValidationError("Question ID does not exist")

        return question

    def validate_condition_id(self, value):
        question = self._get_viewable_question(value)

        if question.type != Question.QuestionType.BINARY:
            raise ValidationError("Condition can only be binary question")

        return value

    def validate_condition_child_id(self, value):
        self._get_viewable_question(value)

        return value


class GroupOfQuestionsSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupOfQuestions
        fields = (
            "id",
            "group_variable",
            "graph_type",
            "subquestions_order",
        )


class GroupOfQuestionsWriteSerializer(serializers.ModelSerializer):
    questions = QuestionWriteSerializer(many=True, required=True, partial=True)

    class Meta:
        model = GroupOfQuestions
        fields = (
            "questions",
            "fine_print",
            "resolution_criteria",
            "description",
            "group_variable",
            "subquestions_order",
            "graph_type",
        )

    def validate_questions(self, data: list[str]):
        if not data:
            raise ValidationError("A question group must have at least one subquestion")

        return data


class GroupOfQuestionsUpdateSerializer(GroupOfQuestionsWriteSerializer):
    delete = serializers.ListField(child=serializers.IntegerField(), required=False)
    questions = QuestionUpdateSerializer(many=True, required=True, partial=True)

    class Meta(GroupOfQuestionsWriteSerializer.Meta):
        fields = GroupOfQuestionsWriteSerializer.Meta.fields + ("delete",)


class ForecastSerializer(serializers.ModelSerializer):
    quartiles = serializers.SerializerMethodField()
    scaling = serializers.SerializerMethodField()
    options = serializers.SerializerMethodField()
    question_type = serializers.CharField(source="question.type")
    question_unit = serializers.CharField(source="question.unit")

    class Meta:
        model = Forecast
        fields = (
            "start_time",
            "probability_yes",
            "probability_yes_per_category",
            "continuous_cdf",
            "quartiles",
            "scaling",
            "options",
            "question_type",
            "question_unit",
        )

    def get_options(self, forecast: Forecast) -> list[str] | None:
        # Multiple choice PMFs are indexed against every option the question has
        # ever had, not just the current ones, so labels must match that list.
        question = forecast.question
        if question.options_history:
            return get_all_options_from_history(question.options_history)
        return question.options

    def get_quartiles(self, forecast: Forecast):
        question = forecast.question
        if question.type in QUESTION_CONTINUOUS_TYPES:
            return get_scaled_quartiles_from_cdf(forecast.continuous_cdf, question)

    def get_scaling(self, forecast: Forecast):
        question = forecast.question
        return {
            "range_max": question.range_max,
            "range_min": question.range_min,
            "zero_point": question.zero_point,
        }


class MyForecastSerializer(serializers.ModelSerializer):
    start_time = serializers.SerializerMethodField()
    end_time = serializers.SerializerMethodField()
    forecast_values = serializers.SerializerMethodField()
    interval_lower_bounds = serializers.SerializerMethodField()
    centers = serializers.SerializerMethodField()
    interval_upper_bounds = serializers.SerializerMethodField()

    class Meta:
        model = Forecast
        fields = (
            "question_id",
            "author_id",
            "start_time",
            "end_time",
            "forecast_values",
            "interval_lower_bounds",
            "centers",
            "interval_upper_bounds",
            "distribution_input",
            "resilience",
        )

    def get_start_time(self, forecast: Forecast):
        return forecast.start_time.timestamp()

    def get_end_time(self, forecast: Forecast):
        return forecast.end_time.timestamp() if forecast.end_time else None

    def get_forecast_values(self, forecast: Forecast) -> list[float] | None:
        if forecast.probability_yes is not None:
            return [1 - forecast.probability_yes, forecast.probability_yes]
        if forecast.probability_yes_per_category:
            return forecast.probability_yes_per_category
        else:
            return forecast.continuous_cdf

    def get_interval_lower_bounds(self, forecast: Forecast) -> list[float] | None:
        if forecast.continuous_cdf:
            return percent_point_function(forecast.continuous_cdf, [25])

    def get_centers(self, forecast: Forecast) -> list[float] | None:
        if forecast.continuous_cdf:
            return percent_point_function(forecast.continuous_cdf, [50])

    def get_interval_upper_bounds(self, forecast: Forecast) -> list[float] | None:
        if forecast.continuous_cdf:
            return percent_point_function(forecast.continuous_cdf, [75])


class ForecastWriteSerializer(serializers.ModelSerializer):
    question = serializers.IntegerField()

    probability_yes = serializers.FloatField(allow_null=True, required=False)
    probability_yes_per_category = serializers.DictField(
        child=serializers.FloatField(allow_null=True), allow_null=True, required=False
    )
    continuous_cdf = serializers.ListField(
        child=serializers.FloatField(),
        allow_null=True,
        allow_empty=False,
        required=False,
    )
    percentiles = serializers.JSONField(allow_null=True, required=False)

    distribution_input = serializers.JSONField(allow_null=True, required=False)

    resilience = serializers.FloatField(
        min_value=0.0, max_value=1.0, allow_null=True, required=False
    )

    class Meta:
        model = Forecast
        fields = (
            "question",
            "continuous_cdf",
            "probability_yes",
            "probability_yes_per_category",
            "percentiles",
            "distribution_input",
            "end_time",
            "resilience",
        )

    def binary_validation(self, probability_yes):
        if probability_yes is None:
            raise serializers.ValidationError("probability_yes is required")
        probability_yes = float(probability_yes)
        if not (probability_yes >= 0.001 and probability_yes <= 0.999):
            raise serializers.ValidationError(
                "probability_yes should be between 0.001 and 0.999 (inclusive)"
            )
        return probability_yes

    def multiple_choice_validation(
        self,
        probability_yes_per_category: dict[str, float | None],
        current_options: list[str],
        options_history: OptionsHistoryType | None,
    ):
        if probability_yes_per_category is None:
            raise serializers.ValidationError(
                "probability_yes_per_category is required"
            )
        if not isinstance(probability_yes_per_category, dict):
            raise serializers.ValidationError("Forecast must be a dictionary")
        if not set(current_options).issubset(set(probability_yes_per_category.keys())):
            raise serializers.ValidationError(
                f"Forecast must reflect current options: {current_options}"
            )
        all_options = get_all_options_from_history(options_history)
        if not set(probability_yes_per_category.keys()).issubset(set(all_options)):
            raise serializers.ValidationError(
                "Forecast contains probabilities for unknown options"
            )

        values: list[float | None] = []
        for option in all_options:
            value = probability_yes_per_category.get(option, None)
            if option in current_options:
                if (value is None) or (not (0.001 <= value <= 0.999)):
                    raise serializers.ValidationError(
                        "Probabilities for current options must be between 0.001 and 0.999"
                    )
            elif value is not None:
                raise serializers.ValidationError(
                    f"Probability for inactive option '{option}' must be null or absent"
                )
            values.append(value)
        if not np.isclose(sum(filter(None, values)), 1):
            raise serializers.ValidationError(
                "Forecast values must sum to 1.0. "
                f"Received {probability_yes_per_category} which is interpreted as "
                f"values: {values} representing {all_options} "
                f"with current options {current_options}"
            )
        return values

    def continuous_validation(self, continuous_cdf, question: Question):
        if continuous_cdf is None or len(continuous_cdf) == 0:
            raise serializers.ValidationError(
                "continuous_cdf is required for continuous questions"
            )
        continuous_cdf = np.round(continuous_cdf, 10).tolist()
        errors = ""
        inbound_pmf = np.round(
            [
                continuous_cdf[i + 1] - continuous_cdf[i]
                for i in range(len(continuous_cdf) - 1)
            ],
            9,
        )
        inbound_outcome_count = (
            question.inbound_outcome_count
            if question.inbound_outcome_count
            else DEFAULT_INBOUND_OUTCOME_COUNT
        )
        if len(continuous_cdf) != (inbound_outcome_count + 1):
            errors += (
                f"continuous_cdf for question {question.id} must "
                f"have {inbound_outcome_count + 1} values.\n"
            )
        min_diff = np.round(
            0.01 / inbound_outcome_count,
            9,
        )  # 0.00005 by default
        if not all(inbound_pmf >= min_diff):
            errors += (
                "continuous_cdf must be increasing by at least "
                f"{min_diff} at every step.\n"
            )
        # Check if maximum difference between cdf points is acceptable
        # (0.2 if inbound outcome count is the default 200)
        max_diff = 0.2 * DEFAULT_INBOUND_OUTCOME_COUNT / inbound_outcome_count
        if not all(inbound_pmf <= max_diff):
            errors += (
                "continuous_cdf must be increasing by no more than "
                f"{max_diff} at every step.\n"
            )
        if question.open_lower_bound:
            if not continuous_cdf[0] >= 0.001:
                errors += (
                    "continuous_cdf at lower bound must be at least 0.001"
                    " due to lower bound being open.\n"
                )
        else:
            if not continuous_cdf[0] == 0.00:
                errors += (
                    "continuous_cdf[0] must be 0.0 for questions with a closed lower bound "
                    "(outcomes strictly below the lower bound are impossible). "
                    "If you want to assign probability to the outcome equalling the lower bound, "
                    "place that mass in the first inbound bucket by increasing cdf[1].\n"
                )
        if question.open_upper_bound:
            if not continuous_cdf[-1] <= 0.999:
                errors += (
                    "continuous_cdf at upper bound must be at most 0.999"
                    " due to upper bound being open.\n"
                )
        else:
            if not continuous_cdf[-1] == 1.00:
                errors += (
                    "continuous_cdf at upper bound must be 1.00"
                    " due to upper bound being closed.\n"
                )
        if errors:
            raise serializers.ValidationError("CDF Invalid:\n" + errors)

        return continuous_cdf

    def validate(self, data):
        question_id = data.get("question")
        if not question_id:
            raise serializers.ValidationError("question is required")

        questions = Question.objects.filter(id=question_id)
        # With a user in context, questions they can't view are treated exactly
        # like missing ones, so their ids, types and options can't be probed
        if "user" in self.context:
            questions = questions.filter(
                post__in=Post.objects.filter_permission(user=self.context["user"])
            )

        question = questions.first()
        if not question:
            raise serializers.ValidationError(
                f"question with id {question_id} does not exist. "
                "Check if you are forecasting with the Post Id accidentally instead."
            )

        if data.get("end_time") and data["end_time"] <= timezone.now():
            raise serializers.ValidationError("Forecast end_time mut be in the future")

        probability_yes = data.get("probability_yes")
        probability_yes_per_category = data.get("probability_yes_per_category")
        continuous_cdf = data.get("continuous_cdf")

        if question.type == Question.QuestionType.BINARY:
            if probability_yes_per_category or continuous_cdf:
                raise serializers.ValidationError(
                    "Only probability_yes should be provided for binary questions"
                )
            data["probability_yes"] = self.binary_validation(probability_yes)
        elif question.type == Question.QuestionType.MULTIPLE_CHOICE:
            if probability_yes or continuous_cdf:
                raise serializers.ValidationError(
                    "Only probability_yes_per_category should be "
                    "provided for multiple choice questions"
                )
            data["probability_yes_per_category"] = self.multiple_choice_validation(
                probability_yes_per_category, question.options, question.options_history
            )
        else:  # Continuous question
            if probability_yes or probability_yes_per_category:
                raise serializers.ValidationError(
                    "Only continuous_cdf should be provided for continuous questions"
                )
            data["continuous_cdf"] = self.continuous_validation(
                continuous_cdf, question
            )

        return data


class ForecastWithdrawSerializer(serializers.Serializer):
    question = serializers.IntegerField(required=True)
    withdraw_at = serializers.DateTimeField(required=False)


def serialize_question(
    question: Question,
    current_user: User | None = None,
    post: Post | None = None,
    aggregate_forecasts: list[AggregateForecast] = None,
    full_forecast_values: bool = False,
    minimize: bool = True,
    include_descriptions: bool = False,
    question_movement: QuestionMovement | None = None,
    question_average_coverage: float = None,
    coherence_links: list[dict] = None,
    coherence_link_aggregations: list[dict] = None,
):
    """
    Serializes question object
    """

    serialized_data = QuestionSerializer(question).data

    serialized_data.update(
        {
            "coherence_links": coherence_links,
            "coherence_link_aggregations": coherence_link_aggregations,
        }
    )

    if include_descriptions:
        serialized_data.update(
            {
                "description": question.description,
                "resolution_criteria": question.resolution_criteria,
                "fine_print": question.fine_print,
            }
        )

    if post:
        serialized_data["short_title"] = post.short_title

    serialized_data["post_id"] = post.id if post else question.post_id
    serialized_data["aggregations"] = serialize_question_aggregations(
        question, aggregate_forecasts, full_forecast_values, minimize
    )
    serialized_data["average_coverage"] = question_average_coverage
    # Staff who asked to see shadow aggregations see them in place of the default
    if shows_shadow_aggregations(current_user):
        for method in SHADOW_AGGREGATION_METHODS:
            if serialized_data["aggregations"].get(method, {}).get("history"):
                serialized_data["default_aggregation_method"] = method

    if question_movement:
        if default_agg := serialized_data["aggregations"].get(
            question.default_aggregation_method
        ):
            default_agg["movement"] = question_movement

    if (
        current_user
        and not current_user.is_anonymous
        and hasattr(question, "request_user_forecasts")
    ):
        scores = question.user_scores
        archived_scores = question.user_archived_scores
        user_forecasts = question.request_user_forecasts
        last_forecast = user_forecasts[-1] if user_forecasts else None
        # if the user has a pre-registered forecast,
        # replace the current forecast and anything after it
        if question.type == Question.QuestionType.MULTIPLE_CHOICE:
            # Right now, Multiple Choice is the only type that can have pre-registered
            # forecasts
            if last_forecast and last_forecast.start_time > timezone.now():
                user_forecasts = [
                    f for f in user_forecasts if f.start_time < timezone.now()
                ]
                if user_forecasts:
                    # last_forecast.start_time = user_forecasts[-1].start_time
                    # user_forecasts[-1] = last_forecast
                    user_forecasts[-1].end_time = last_forecast.end_time
                else:
                    last_forecast.start_time = timezone.now()
                    user_forecasts = [last_forecast]
        if (
            last_forecast
            and last_forecast.end_time
            and question.actual_close_time
            and (last_forecast.end_time > question.actual_close_time)
        ):
            last_forecast.end_time = None
        serialized_data["my_forecasts"] = {
            "history": MyForecastSerializer(
                user_forecasts,
                context={"include_forecast_values": False},
                many=True,
            ).data,
            "latest": (
                MyForecastSerializer(last_forecast).data if last_forecast else None
            ),
            "score_data": dict(),
        }
        for score in scores:
            serialized_data["my_forecasts"]["score_data"][
                score.score_type + "_score"
            ] = score.score
            if score.score_type == "peer":
                serialized_data["my_forecasts"]["score_data"]["coverage"] = (
                    score.coverage
                )
            if score.score_type == "relative_legacy":
                serialized_data["my_forecasts"]["score_data"]["weighted_coverage"] = (
                    score.coverage
                )
        for score in archived_scores:
            serialized_data["my_forecasts"]["score_data"][
                score.score_type + "_archived_score"
            ] = score.score
            if score.score_type == "peer":
                serialized_data["my_forecasts"]["score_data"]["coverage"] = (
                    score.coverage
                )
            if score.score_type == "relative_legacy":
                serialized_data["my_forecasts"]["score_data"]["weighted_coverage"] = (
                    score.coverage
                )

    return serialized_data


def serialize_conditional(
    conditional: Conditional,
    current_user: User = None,
    post: Post = None,
    aggregate_forecasts: dict[Question, AggregateForecast] = None,
    include_descriptions: bool = False,
    question_movements: dict[Question, QuestionMovement | None] = None,
):
    question_movements = question_movements or {}

    # Serialization of basic data
    serialized_data = ConditionalSerializer(conditional).data

    # Generic questions
    parent_question_aggregate_forecasts = (
        aggregate_forecasts.get(conditional.condition) or []
        if aggregate_forecasts
        else None
    )
    child_question_aggregate_forecasts = (
        aggregate_forecasts.get(conditional.condition_child) or []
        if aggregate_forecasts
        else None
    )

    serialized_data["condition"] = serialize_question(
        conditional.condition,
        current_user=current_user,
        post=conditional.condition.get_post(),
        aggregate_forecasts=parent_question_aggregate_forecasts,
        include_descriptions=include_descriptions,
    )

    serialized_data["condition_child"] = serialize_question(
        conditional.condition_child,
        current_user=current_user,
        post=conditional.condition_child.get_post(),
        aggregate_forecasts=child_question_aggregate_forecasts,
        include_descriptions=include_descriptions,
    )

    # Autogen questions
    question_yes_aggregate_forecasts = (
        aggregate_forecasts.get(conditional.question_yes) or []
        if aggregate_forecasts
        else None
    )
    serialized_data["question_yes"] = serialize_question(
        conditional.question_yes,
        current_user=current_user,
        post=post,
        aggregate_forecasts=question_yes_aggregate_forecasts,
        include_descriptions=include_descriptions,
        question_movement=question_movements.get(conditional.question_yes),
    )

    question_no_aggregate_forecasts = (
        aggregate_forecasts.get(conditional.question_no) or []
        if aggregate_forecasts
        else None
    )
    serialized_data["question_no"] = serialize_question(
        conditional.question_no,
        current_user=current_user,
        post=post,
        aggregate_forecasts=question_no_aggregate_forecasts,
        include_descriptions=include_descriptions,
        question_movement=question_movements.get(conditional.question_no),
    )

    return serialized_data


def serialize_group(
    group: GroupOfQuestions,
    current_user: User = None,
    post: Post = None,
    aggregate_forecasts: dict[Question, AggregateForecast] = None,
    include_descriptions: bool = False,
    question_movements: dict[Question, QuestionMovement | None] = None,
    question_average_coverages: dict[Question, float] | None = None,
):
    question_movements = question_movements or {}

    # Serialization of basic data
    serialized_data = GroupOfQuestionsSerializer(group).data

    if include_descriptions:
        serialized_data.update(
            {
                "description": group.description,
                "resolution_criteria": group.resolution_criteria,
                "fine_print": group.fine_print,
            }
        )

    serialized_data["questions"] = []

    questions = group.questions.all()
    for question in questions:
        serialized_data["questions"].append(
            serialize_question(
                question,
                current_user=current_user,
                post=post,
                aggregate_forecasts=(
                    aggregate_forecasts.get(question) or []
                    if aggregate_forecasts
                    else None
                ),
                include_descriptions=include_descriptions,
                question_movement=question_movements.get(question),
                question_average_coverage=question_average_coverages.get(question),
            )
        )

    return serialized_data


def validate_question_resolution(question: Question, resolution: str) -> str:
    if resolution in UnsuccessfulResolutionType:
        return resolution

    if question.type == Question.QuestionType.BINARY:
        return serializers.ChoiceField(choices=["yes", "no"]).run_validation(resolution)
    if question.type == Question.QuestionType.MULTIPLE_CHOICE:
        return serializers.ChoiceField(
            choices=get_all_options_from_history(question.options_history)
        ).run_validation(resolution)

    # Continuous question
    if resolution == "above_upper_bound":
        if not question.open_upper_bound:
            raise ValidationError(
                "Resolution must be below the upper bound due to a closed upper bound."
            )
        return resolution
    if resolution == "below_lower_bound":
        if not question.open_lower_bound:
            raise ValidationError(
                "Resolution must be above the lower bound due to a closed lower bound."
            )
        return resolution

    if question.type in [Question.QuestionType.NUMERIC, Question.QuestionType.DISCRETE]:
        resolution = serializers.FloatField().run_validation(resolution)
        range_min = question.range_min
        range_max = question.range_max
    else:  # question.type == Question.QuestionType.DATE
        resolution = serializers.DateTimeField().run_validation(resolution)
        range_min = datetime.fromtimestamp(question.range_min, tz=dt_timezone.utc)
        range_max = datetime.fromtimestamp(question.range_max, tz=dt_timezone.utc)

    if resolution > range_max and not question.open_upper_bound:
        raise ValidationError(
            f"Resolution must be below {range_max} due to a closed upper bound. "
            f"Received {resolution}"
        )
    if resolution < range_min and not question.open_lower_bound:
        raise ValidationError(
            f"Resolution must be above {range_min} due to a closed lower bound. "
            f"Received {resolution}"
        )
    return str(resolution)


def validate_question_resolution_bounds(
    question: Question,
    resolution: str,
    lower_bound: str | None,
    upper_bound: str | None,
) -> tuple[str | None, str | None]:
    """
    `resolution` must already be validated. Returns the normalized bounds, or
    (None, None) when neither is given.
    """
    if lower_bound in (None, "") and upper_bound in (None, ""):
        return None, None
    if lower_bound in (None, "") or upper_bound in (None, ""):
        raise ValidationError("Provide both resolution bounds or neither.")
    if question.type not in [
        Question.QuestionType.NUMERIC,
        Question.QuestionType.DATE,
    ]:
        raise ValidationError(
            "Resolution bounds are only supported for numeric and date questions."
        )
    if resolution in UnsuccessfulResolutionType or resolution in [
        "below_lower_bound",
        "above_upper_bound",
    ]:
        raise ValidationError("Resolution bounds require a known resolution value.")

    if question.type == Question.QuestionType.NUMERIC:
        field = serializers.FloatField()
    else:
        field = serializers.DateTimeField()
    lower_bound = str(field.run_validation(lower_bound))
    upper_bound = str(field.run_validation(upper_bound))

    value = string_location_to_scaled_location(resolution, question)
    lower = string_location_to_scaled_location(lower_bound, question)
    upper = string_location_to_scaled_location(upper_bound, question)
    if not (question.range_min <= value <= question.range_max):
        raise ValidationError(
            "Resolution bounds require a resolution within the question's range."
        )
    if not (question.range_min <= lower and upper <= question.range_max):
        raise ValidationError(
            "Resolution bounds must be within the question's range "
            f"[{question.range_min}, {question.range_max}]."
        )
    if not (lower <= value <= upper) or lower == upper:
        raise ValidationError(
            "Resolution bounds must satisfy lower <= resolution <= upper, "
            "with lower < upper."
        )
    return lower_bound, upper_bound


class OldForecastWriteSerializer(serializers.Serializer):
    prediction = serializers.FloatField(required=True)

    def validate_prediction(self, value):
        if value < 0.001 or value > 0.999:
            raise serializers.ValidationError(
                "Probability value should be between 0.001 and 0.999"
            )
        return value


class QuestionApproveSerializer(serializers.Serializer):
    published_at = serializers.DateTimeField(required=True)
    open_time = serializers.DateTimeField(required=True)
    cp_reveal_time = serializers.DateTimeField(required=True)
    scheduled_close_time = serializers.DateTimeField(required=True)
    scheduled_resolve_time = serializers.DateTimeField(required=True)


class QuestionsCommunityPredictionsSerializer(serializers.Serializer):
    question_ids = serializers.ListField(
        child=serializers.IntegerField(), required=True
    )
    # timestamp applies the same datetime to every question_id.
    # timestamps (parallel list) takes priority when provided.
    timestamp = serializers.DateTimeField(required=False, default=None)
    timestamps = serializers.ListField(
        child=serializers.DateTimeField(), required=False, default=None
    )

    def validate(self, data):
        question_ids = data.get("question_ids", [])
        if not question_ids:
            raise serializers.ValidationError(
                "question_ids is required and must be non-empty"
            )
        timestamps = data.get("timestamps")
        timestamp = data.get("timestamp")
        if timestamps is not None:
            if len(timestamps) != len(question_ids):
                raise serializers.ValidationError(
                    f"timestamps length ({len(timestamps)}) must match "
                    f"question_ids length ({len(question_ids)})"
                )
        elif timestamp is None:
            raise serializers.ValidationError(
                "either timestamp or timestamps is required"
            )
        return data

    def get_per_question_timestamps(self) -> list[datetime]:
        timestamps = self.validated_data.get("timestamps")
        if timestamps is not None:
            return timestamps
        return [self.validated_data["timestamp"]] * len(
            self.validated_data["question_ids"]
        )


def serialize_question_movement(
    question: Question,
    f1: AggregateForecast,
    f2: AggregateForecast,
    period: timedelta,
    threshold: float = 0.0,
) -> dict | None:
    divergence = prediction_difference_for_sorting(
        f1.get_prediction_values(),
        f2.get_prediction_values(),
        question.type,
    )

    if divergence >= threshold:
        display_diff = get_difference_display(
            f1,
            f2,
            question,
        )

        options_count = len(display_diff)

        # Finds max difference for multiple choice cases
        option_index, (direction, change) = max(
            enumerate(display_diff), key=lambda x: x[1][1]
        )

        return {
            "divergence": divergence,
            "direction": direction,
            "movement": change,
            "period": period,
            "option_index": option_index if options_count > 1 else None,
        }

    return
