import pytest
import numpy as np
from datetime import datetime, timedelta, timezone as dt_timezone

from django.db import connection
from django.test.utils import CaptureQueriesContext

from projects.models import Project
from projects.permissions import ObjectPermission
from questions.types import AggregationMethod
from questions.models import Question, AggregateForecast, Forecast
from scoring.models import Leaderboard, LeaderboardEntry, Reputation
from users.models import User
from utils.the_math.aggregations import (
    AGGREGATIONS,
    summarize_array,
    ForecastSet,
    get_aggregation_by_name,
    get_aggregation_history,
    get_aggregations_at_time,
    UnweightedAggregation,
    RecencyWeightedAggregation,
    ProAggregation,
    MedalistsAggregation,
    SilverMedalistsAggregation,
    GoldMedalistsAggregation,
    JoinedBeforeDateAggregation,
    ReputationWeightedAggregation,
    compute_weighted_semi_standard_deviations,
)
from utils.typing import (
    ForecastValues,
    ForecastsValues,
    Weights,
)


@pytest.mark.parametrize(
    "array, max_size, expected_array",
    [
        ([], 10, []),
        (range(10), 10, range(10)),
        (range(10), 150, range(10)),
        (range(5), 3, [0, 2, 4]),
        ([1, 1.1, 1.2, 1.5, 2, 3, 4, 5], 3, [1, 3, 5]),
        (range(10), 5, [0, 3, 5, 7, 9]),
    ],
)
def test_summarize_array(array, max_size, expected_array):
    summarized = summarize_array(array, max_size)

    # Check that the summarized list has the correct length
    assert np.allclose(summarized, expected_array)


class TestAggregations:
    @pytest.mark.parametrize(
        "forecasts_values, weights, expected",
        [
            (
                [[0.5, 0.5]],
                None,
                ([0.0, 0.0], [0.0, 0.0]),
            ),  # Trivial
            (
                [
                    [0.5, 0.5],
                    [0.5, 0.5],
                    [0.5, 0.5],
                ],
                None,
                ([0.0, 0.0], [0.0, 0.0]),
            ),  # 3 unwavaring forecasts
            (
                [
                    [0.2, 0.8],
                    [0.5, 0.5],
                    [0.8, 0.2],
                ],
                None,
                ([0.3, 0.3], [0.3, 0.3]),
            ),  # 3 unwavaring forecasts
            (
                [
                    [0.6, 0.15, None, 0.25],
                    [0.6, 0.15, None, 0.25],
                ],
                None,
                ([0.0, 0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 0.0]),
            ),  # identical forecasts with placeholders
            (
                [
                    [0.4, 0.25, None, 0.35],
                    [0.6, 0.15, None, 0.25],
                ],
                None,
                ([0.1, 0.05, 0.0, 0.05], [0.1, 0.05, 0.0, 0.05]),
            ),  # minorly different forecasts with placeholders
        ],
    )
    def test_compute_weighted_semi_standard_deviations(
        self,
        forecasts_values: ForecastsValues,
        weights: Weights | None,
        expected: tuple[ForecastValues, ForecastValues],
    ):
        result = compute_weighted_semi_standard_deviations(forecasts_values, weights)
        rl, ru = result
        el, eu = expected
        for v, e in zip(rl, el):
            np.testing.assert_approx_equal(v, e)
        for v, e in zip(ru, eu):
            np.testing.assert_approx_equal(v, e)

    @pytest.mark.parametrize("aggregation_name", [Agg.method for Agg in AGGREGATIONS])
    def test_aggregations_initialize(
        self, question_binary: Question, aggregation_name: str
    ):
        question_binary.open_time = datetime(2015, 1, 1, tzinfo=dt_timezone.utc)
        user = User.objects.create(
            username="user",
            date_joined=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
            metadata={"pro_details": {"is_current_pro": True}},
        )
        project, _ = Project.objects.get_or_create(
            name="test_project",
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
        )
        leaderboard, _ = Leaderboard.objects.get_or_create(
            project=project,
            finalize_time=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )
        LeaderboardEntry.objects.get_or_create(
            leaderboard=leaderboard,
            user=user,
            medal="gold",
            score=0,
            calculated_on=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )

        aggregation = get_aggregation_by_name(aggregation_name)(
            question=question_binary,
            all_forecaster_ids=[user.id],
            joined_before=datetime.fromisoformat("2023-01-01"),
        )
        entry = aggregation.calculate_aggregation_entry(
            forecast_set=ForecastSet(
                forecasts_values=[[0.5, 0.5]],
                timestep=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                forecaster_ids=[user.id],
                timesteps=[datetime(2023, 1, 1, tzinfo=dt_timezone.utc)],
            ),
        )
        assert entry

    @pytest.mark.parametrize(
        "init_params, forecast_set, include_stats, histogram, expected",
        [
            (
                {},
                ForecastSet(
                    forecasts_values=[[0.5, 0.5]],
                    timestep=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1],
                    timesteps=[datetime(2023, 1, 1, tzinfo=dt_timezone.utc)],
                ),
                False,
                False,
                AggregateForecast(
                    start_time=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.5, 0.5],
                    forecaster_count=1,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[[0.5, 0.5]],
                    timestep=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1],
                    timesteps=[datetime(2023, 1, 1, tzinfo=dt_timezone.utc)],
                ),
                True,
                True,
                AggregateForecast(
                    start_time=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.5, 0.5],
                    forecaster_count=1,
                    interval_lower_bounds=[0.5, 0.5],
                    centers=[0.5, 0.5],
                    interval_upper_bounds=[0.5, 0.5],
                    means=[0.5, 0.5],
                    histogram=[0] * 50 + [1] + [0] * 49,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2],
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                False,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=2,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2],
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                True,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=2,
                    interval_lower_bounds=[0.2, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.8],
                    means=[0.3, 0.7],
                    histogram=[0] * 60 + [1] + [0] * 19 + [1] + [0] * 19,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.3, 0.7],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2, 3],
                    timesteps=[
                        datetime(2021, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=3,
                    interval_lower_bounds=[0.2, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.8],
                    means=[0.3, 0.7],
                    histogram=None,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.1, 0.9],
                        [0.3, 0.7],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2, 3],
                    timesteps=[
                        datetime(2021, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=3,
                    interval_lower_bounds=[0.1, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.9],
                    means=[0.8 / 3, 2.2 / 3],
                    histogram=None,
                ),
            ),
            # Multiple choice with placeholders
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.6, 0.15, float("nan"), 0.25],
                        [0.6, 0.25, float("nan"), 0.15],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2],
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[0.6, 0.20, None, 0.20],
                    interval_lower_bounds=[0.6, 0.15, None, 0.15],
                    centers=[0.6, 0.20, None, 0.20],
                    interval_upper_bounds=[0.6, 0.25, None, 0.25],
                    means=[0.6, 0.20, None, 0.20],
                    forecaster_count=2,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.6, 0.15, float("nan"), 0.25],
                        [0.6, 0.25, float("nan"), 0.15],
                        [0.4, 0.35, float("nan"), 0.25],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2, 3],
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.UNWEIGHTED,
                    forecast_values=[
                        0.5453965360072925,
                        0.22730173199635367,
                        None,
                        0.22730173199635367,
                    ],
                    interval_lower_bounds=[
                        0.3635976906715284,
                        0.1363810391978122,
                        None,
                        0.1363810391978122,
                    ],
                    centers=[
                        0.5453965360072925,
                        0.22730173199635367,
                        None,
                        0.22730173199635367,
                    ],
                    interval_upper_bounds=[
                        0.5453965360072925,
                        0.3182224247948951,
                        None,
                        0.22730173199635367,
                    ],
                    means=[
                        0.5333333333333333,
                        0.25,
                        None,
                        0.21666666666666667,
                    ],
                    forecaster_count=3,
                ),
            ),
        ],
    )
    def test_UnweightedAggregation(
        self,
        question_binary: Question,
        question_multiple_choice: Question,
        init_params: dict,
        forecast_set: ForecastSet,
        include_stats: bool,
        histogram: bool,
        expected: AggregateForecast,
    ):
        if len(forecast_set.forecasts_values[0]) == 2:
            question = question_binary
        else:
            question = question_multiple_choice

        aggregation = UnweightedAggregation(question=question, **init_params)
        new_aggregation: AggregateForecast = aggregation.calculate_aggregation_entry(
            forecast_set, include_stats, histogram
        )
        for key in [
            "start_time",
            "forecaster_count",
            "forecast_values",
            "interval_lower_bounds",
            "centers",
            "interval_upper_bounds",
            "means",
            "histogram",
        ]:
            new_value = getattr(new_aggregation, key)
            expected_value = getattr(expected, key)
            if new_value == expected_value:
                continue
            for n, e in zip(new_value, expected_value):
                assert n == e or np.isclose(n, e)

    @pytest.mark.parametrize(
        "init_params, forecast_set, include_stats, histogram, expected",
        [
            (
                {},
                ForecastSet(
                    forecasts_values=[[0.5, 0.5]],
                    timestep=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[datetime(2023, 1, 1, tzinfo=dt_timezone.utc)],
                ),
                False,
                False,
                AggregateForecast(
                    start_time=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.5, 0.5],
                    forecaster_count=1,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[[0.5, 0.5]],
                    timestep=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[datetime(2023, 1, 1, tzinfo=dt_timezone.utc)],
                ),
                True,
                True,
                AggregateForecast(
                    start_time=datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.5, 0.5],
                    forecaster_count=1,
                    interval_lower_bounds=[0.5, 0.5],
                    centers=[0.5, 0.5],
                    interval_upper_bounds=[0.5, 0.5],
                    means=[0.5, 0.5],
                    histogram=[0] * 50 + [1] + [0] * 49,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                False,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=2,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                True,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=2,
                    interval_lower_bounds=[0.2, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.8],
                    means=[0.3, 0.7],
                    histogram=[0] * 60 + [1] + [0] * 19 + [1] + [0] * 19,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.3, 0.7],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[
                        datetime(2021, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=3,
                    interval_lower_bounds=[0.3, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.7],
                    means=[0.32350213768407476, 0.6764978623159252],
                    histogram=None,
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.3, 0.7],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[
                        datetime(2021, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                True,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.3, 0.7],
                    forecaster_count=3,
                    interval_lower_bounds=[0.3, 0.6],
                    centers=[0.3, 0.7],
                    interval_upper_bounds=[0.4, 0.7],
                    means=[0.32350213768407476, 0.6764978623159252],
                    histogram=(
                        [0] * 60
                        + [1]
                        + [0] * 9
                        + [0.7277212189012763]
                        + [0] * 9
                        + [0.48092170020263214]
                        + [0] * 19
                    ),
                ),
            ),
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.2, 0.8],
                        [0.3, 0.7],
                        [0.5, 0.5],
                        [0.4, 0.6],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    timesteps=[
                        datetime(2021, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.4, 0.6],
                    forecaster_count=4,
                    interval_lower_bounds=[0.3, 0.5],
                    centers=[0.4, 0.6],
                    interval_upper_bounds=[0.5, 0.7],
                    means=[0.38038738350522694, 0.6196126164947732],
                    histogram=None,
                ),
            ),
            # Multiple choice with placeholders
            (
                {},
                ForecastSet(
                    forecasts_values=[
                        [0.6, 0.15, float("nan"), 0.25],
                        [0.6, 0.25, float("nan"), 0.15],
                    ],
                    timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    forecaster_ids=[1, 2],
                    timesteps=[
                        datetime(2022, 1, 1, tzinfo=dt_timezone.utc),
                        datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                    ],
                ),
                True,
                False,
                AggregateForecast(
                    start_time=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
                    method=AggregationMethod.RECENCY_WEIGHTED,
                    forecast_values=[0.6, 0.20, None, 0.20],
                    interval_lower_bounds=[0.6, 0.15, None, 0.15],
                    centers=[0.6, 0.20, None, 0.20],
                    interval_upper_bounds=[0.6, 0.25, None, 0.25],
                    means=[0.6, 0.20, None, 0.20],
                    forecaster_count=2,
                ),
            ),
        ],
    )
    def test_RecencyWeightedAggregation(
        self,
        question_binary: Question,
        question_multiple_choice: Question,
        init_params: dict,
        forecast_set: ForecastSet,
        include_stats: bool,
        histogram: bool,
        expected: AggregateForecast,
    ):
        if len(forecast_set.forecasts_values[0]) == 2:
            question = question_binary
        else:
            question = question_multiple_choice

        aggregation = RecencyWeightedAggregation(question=question, **init_params)
        new_aggregation = aggregation.calculate_aggregation_entry(
            forecast_set, include_stats, histogram
        )
        for key in [
            "start_time",
            "forecaster_count",
            "forecast_values",
            "interval_lower_bounds",
            "centers",
            "interval_upper_bounds",
            "means",
            "histogram",
        ]:
            new_value = getattr(new_aggregation, key)
            expected_value = getattr(expected, key)
            if new_value == expected_value:
                continue
            for n, e in zip(new_value, expected_value):
                assert n == e or np.isclose(n, e)

    def _setup_reputation_question(self, question: Question) -> None:
        question.open_time = datetime(2022, 1, 1, tzinfo=dt_timezone.utc)
        question.scheduled_close_time = datetime(2025, 1, 1, tzinfo=dt_timezone.utc)
        question.save()

    def _reputation_entry(
        self, question: Question, forecasts: dict[User, list[float]]
    ) -> AggregateForecast | None:
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        forecast_set = ForecastSet(
            forecasts_values=list(forecasts.values()),
            timestep=timestep,
            forecaster_ids=[user.id for user in forecasts],
            timesteps=[timestep] * len(forecasts),
        )
        aggregation = ReputationWeightedAggregation(
            question=question,
            all_forecaster_ids=[user.id for user in forecasts],
        )
        return aggregation.calculate_aggregation_entry(
            forecast_set, include_stats=True, histogram=True
        )

    def test_ReputationWeightedAggregation(self, question_binary: Question):
        self._setup_reputation_question(question_binary)
        high_rep_user = User.objects.create(username="high_rep_user")
        low_rep_user = User.objects.create(username="low_rep_user")
        for user, value in [(high_rep_user, 20.0), (low_rep_user, -5.0)]:
            Reputation.objects.create(
                user=user,
                type=Reputation.ReputationTypes.AVERAGE_PEER_SCORE,
                time=datetime(2020, 1, 1, tzinfo=dt_timezone.utc),
                value=value,
                contribution=50.0,
            )
        high_forecast = [0.2, 0.8]
        low_forecast = [0.8, 0.2]

        new_aggregation = self._reputation_entry(
            question_binary, {low_rep_user: low_forecast, high_rep_user: high_forecast}
        )

        assert new_aggregation
        assert new_aggregation.method == AggregationMethod.REPUTATION_WEIGHTED
        assert new_aggregation.forecaster_count == 2
        # aggregate should be closer to the user with a higher reputation
        aggregate_value = new_aggregation.forecast_values[1]
        assert abs(high_forecast[1] - aggregate_value) < abs(
            low_forecast[1] - aggregate_value
        )

    @pytest.mark.parametrize("stored_value", [None, -1000.0])
    def test_ReputationWeightedAggregation_without_reputation(
        self, question_binary: Question, stored_value: float | None
    ):
        # No Reputation rows at all, or reputations that floor to zero: every
        # forecaster lands on the same floor, so with equal decays the result
        # is the plain mean rather than nothing
        self._setup_reputation_question(question_binary)
        users = [User.objects.create(username=f"user_{i}") for i in range(3)]
        if stored_value is not None:
            for user in users:
                Reputation.objects.create(
                    user=user,
                    type=Reputation.ReputationTypes.AVERAGE_PEER_SCORE,
                    time=datetime(2020, 1, 1, tzinfo=dt_timezone.utc),
                    value=stored_value,
                    contribution=50.0,
                )
        forecasts = [[0.9, 0.1], [0.5, 0.5], [0.1, 0.9]]

        new_aggregation = self._reputation_entry(
            question_binary, dict(zip(users, forecasts))
        )

        assert new_aggregation
        assert new_aggregation.forecaster_count == 3
        assert np.allclose(new_aggregation.forecast_values, np.mean(forecasts, axis=0))

    def test_ReputationWeightedAggregation_invalid_forecast_raises(
        self, question_binary: Question
    ):
        self._setup_reputation_question(question_binary)
        users = [User.objects.create(username=f"user_{i}") for i in range(2)]

        with pytest.raises(Exception):
            self._reputation_entry(
                question_binary, {users[0]: [0.5, 0.5], users[1]: [None, None]}
            )

    def test_ReputationWeightedAggregation_loads_only_looked_up_reputations(
        self, question_binary: Question
    ):
        self._setup_reputation_question(question_binary)
        rng = np.random.default_rng(0)
        base = datetime(2023, 1, 1, tzinfo=dt_timezone.utc)
        reputation_type = Reputation.ReputationTypes.AVERAGE_PEER_SCORE
        users = [User.objects.create(username=f"user_{i}") for i in range(6)]
        # users[5] has no reputation
        history: dict[int, list[tuple[datetime, float, float]]] = {
            user.id: sorted(
                (
                    base + timedelta(microseconds=int(offset)),
                    float(rng.normal()),
                    float(rng.uniform(0, 50)),
                )
                for offset in rng.choice(10**12, size=40, replace=False)
            )
            for user in users[:5]
        }
        Reputation.objects.bulk_create(
            Reputation(
                user_id=user_id,
                type=reputation_type,
                time=time,
                value=value,
                contribution=contribution,
            )
            for user_id, rows in history.items()
            for time, value, contribution in rows
        )
        # a type the aggregation doesn't read
        Reputation.objects.create(
            user=users[0], type="other", time=base, value=99.0, contribution=99.0
        )

        def forecast_times(user: User) -> list[datetime]:
            times = [
                base + timedelta(microseconds=int(offset))
                for offset in rng.choice(10**12, size=4, replace=False)
            ]
            for time, _, _ in history.get(user.id, [])[:2]:
                # on a reputation change, and either side of it
                times += [
                    time,
                    time - timedelta(microseconds=1),
                    time + timedelta(microseconds=1),
                ]
            return times + [base - timedelta(days=1)]

        forecasts = [(user.id, time) for user in users for time in forecast_times(user)]
        forecast_history = [
            ForecastSet(
                forecasts_values=[[0.4, 0.6]] * len(chunk),
                timestep=base + timedelta(days=30 + i),
                forecaster_ids=[user_id for user_id, _ in chunk],
                timesteps=[time for _, time in chunk],
            )
            for i, chunk in enumerate(
                [forecasts[:20], forecasts[10:45], forecasts[40:], forecasts]
            )
        ]
        all_forecaster_ids = {user.id for user in users}

        with CaptureQueriesContext(connection) as queries:
            aggregation = ReputationWeightedAggregation(
                question=question_binary,
                all_forecaster_ids=all_forecaster_ids,
                forecast_history=forecast_history,
            )
        assert len(queries) == 1
        weighting = aggregation.weightings[0]

        def expected(user_id: int, at: datetime) -> tuple[float, float]:
            rows = [row for row in history.get(user_id, []) if row[0] <= at]
            return (rows[-1][1], rows[-1][2]) if rows else (0.0, 0.0)

        used = {
            (user_id, max(row[0] for row in history[user_id] if row[0] <= at))
            for user_id, at in forecasts
            if user_id in history and expected(user_id, at) != (0.0, 0.0)
        }
        loaded = {
            (user_id, datetime.fromtimestamp(epoch, dt_timezone.utc))
            for user_id, (epochs, _, _) in weighting.reputations.items()
            for epoch in epochs.tolist()
        }
        assert loaded == used
        assert len(loaded) < sum(len(rows) for rows in history.values())

        full = ReputationWeightedAggregation(
            question=question_binary, all_forecaster_ids=all_forecaster_ids
        )
        for forecast_set in forecast_history:
            values, contributions = weighting.get_reputations(forecast_set)
            pairs = zip(forecast_set.forecaster_ids, forecast_set.timesteps)
            assert list(zip(values.tolist(), contributions.tolist())) == [
                expected(user_id, at) for user_id, at in pairs
            ]
            assert (
                aggregation.calculate_aggregation_entry(forecast_set).forecast_values
                == full.calculate_aggregation_entry(forecast_set).forecast_values
            )

    def test_ReputationWeightedAggregation_empty_history_loads_nothing(
        self, question_binary: Question
    ):
        self._setup_reputation_question(question_binary)
        empty_set = ForecastSet(
            forecasts_values=[],
            timestep=datetime(2024, 1, 1, tzinfo=dt_timezone.utc),
            forecaster_ids=[],
            timesteps=[],
        )
        with CaptureQueriesContext(connection) as queries:
            aggregation = ReputationWeightedAggregation(
                question=question_binary,
                all_forecaster_ids=set(),
                forecast_history=[empty_set],
            )
        assert len(queries) == 0
        assert aggregation.weightings[0].reputations == {}

    def test_ProAggregation(self, question_binary: Question):
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        pro_user = User.objects.create(
            username="pro_user",
            metadata={"pro_details": {"is_current_pro": True}},
        )
        regular_user = User.objects.create(
            username="regular_user",
        )
        pro_forecast = [0.8, 0.2]
        regular_forecast = [0.3, 0.7]
        forecast_set = ForecastSet(
            forecasts_values=[regular_forecast, pro_forecast],
            timestep=timestep,
            forecaster_ids=[regular_user.id, pro_user.id],
            timesteps=[
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                datetime(2023, 1, 2, tzinfo=dt_timezone.utc),
            ],
        )

        aggregation = ProAggregation(
            question=question_binary,
            all_forecaster_ids=[regular_user.id, pro_user.id],
        )
        new_aggregation = aggregation.calculate_aggregation_entry(forecast_set)

        assert new_aggregation
        assert new_aggregation.method == ProAggregation.method
        assert np.allclose(new_aggregation.forecast_values, pro_forecast)
        assert new_aggregation.forecaster_count == 1
        assert new_aggregation.start_time == timestep

    def test_MedalistsAggregation(self, question_binary: Question):
        question_binary.open_time = datetime(2023, 1, 1, tzinfo=dt_timezone.utc)
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        medalist_user = User.objects.create(username="medalist_user")
        non_medalist = User.objects.create(username="non_medalist")
        project, _ = Project.objects.get_or_create(
            name="test_project",
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
        )
        leaderboard, _ = Leaderboard.objects.get_or_create(
            project=project,
            finalize_time=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )
        LeaderboardEntry.objects.create(
            leaderboard=leaderboard,
            user=medalist_user,
            medal=LeaderboardEntry.Medals.BRONZE,
            score=0,
        )
        medalist_forecast = [0.6, 0.4]
        non_medalist_forecast = [0.2, 0.8]
        forecast_set = ForecastSet(
            forecasts_values=[non_medalist_forecast, medalist_forecast],
            timestep=timestep,
            forecaster_ids=[non_medalist.id, medalist_user.id],
            timesteps=[
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
            ],
        )

        aggregation = MedalistsAggregation(
            question=question_binary,
            all_forecaster_ids=[non_medalist.id, medalist_user.id],
        )
        new_aggregation = aggregation.calculate_aggregation_entry(forecast_set)

        assert new_aggregation
        assert new_aggregation.method == MedalistsAggregation.method
        assert np.allclose(new_aggregation.forecast_values, medalist_forecast)
        assert new_aggregation.forecaster_count == 1
        assert new_aggregation.start_time == timestep

    def test_SilverMedalistsAggregation(self, question_binary: Question):
        question_binary.open_time = datetime(2023, 1, 1, tzinfo=dt_timezone.utc)
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        bronze_medalist = User.objects.create(username="bronze_user")
        silver_medalist = User.objects.create(username="silver_user")
        project, _ = Project.objects.get_or_create(
            name="test_project",
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
        )
        leaderboard, _ = Leaderboard.objects.get_or_create(
            project=project,
            finalize_time=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )
        LeaderboardEntry.objects.create(
            leaderboard=leaderboard,
            user=bronze_medalist,
            medal=LeaderboardEntry.Medals.BRONZE,
            score=0,
        )
        LeaderboardEntry.objects.create(
            leaderboard=leaderboard,
            user=silver_medalist,
            medal=LeaderboardEntry.Medals.SILVER,
            score=0,
        )
        bronze_forecast = [0.2, 0.8]
        silver_forecast = [0.7, 0.3]
        forecast_set = ForecastSet(
            forecasts_values=[bronze_forecast, silver_forecast],
            timestep=timestep,
            forecaster_ids=[bronze_medalist.id, silver_medalist.id],
            timesteps=[
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
            ],
        )

        aggregation = SilverMedalistsAggregation(
            question=question_binary,
            all_forecaster_ids=[bronze_medalist.id, silver_medalist.id],
        )
        new_aggregation = aggregation.calculate_aggregation_entry(forecast_set)

        assert new_aggregation
        assert new_aggregation.method == SilverMedalistsAggregation.method
        assert np.allclose(new_aggregation.forecast_values, silver_forecast)
        assert new_aggregation.forecaster_count == 1
        assert new_aggregation.start_time == timestep

    def test_GoldMedalistsAggregation(self, question_binary: Question):
        question_binary.open_time = datetime(2023, 1, 1, tzinfo=dt_timezone.utc)
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        silver_medalist = User.objects.create(username="silver_user")
        gold_medalist = User.objects.create(username="gold_user")
        project, _ = Project.objects.get_or_create(
            name="test_project",
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
        )
        leaderboard, _ = Leaderboard.objects.get_or_create(
            project=project,
            finalize_time=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )
        LeaderboardEntry.objects.create(
            leaderboard=leaderboard,
            user=silver_medalist,
            medal=LeaderboardEntry.Medals.SILVER,
            score=0,
        )
        LeaderboardEntry.objects.create(
            leaderboard=leaderboard,
            user=gold_medalist,
            medal=LeaderboardEntry.Medals.GOLD,
            score=0,
        )
        silver_forecast = [0.4, 0.6]
        gold_forecast = [0.9, 0.1]
        forecast_set = ForecastSet(
            forecasts_values=[silver_forecast, gold_forecast],
            timestep=timestep,
            forecaster_ids=[silver_medalist.id, gold_medalist.id],
            timesteps=[
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
            ],
        )

        aggregation = GoldMedalistsAggregation(
            question=question_binary,
            all_forecaster_ids=[silver_medalist.id, gold_medalist.id],
        )
        new_aggregation = aggregation.calculate_aggregation_entry(forecast_set)

        assert new_aggregation
        assert new_aggregation.method == GoldMedalistsAggregation.method
        assert np.allclose(new_aggregation.forecast_values, gold_forecast)
        assert new_aggregation.forecaster_count == 1
        assert new_aggregation.start_time == timestep

    def test_JoinedBeforeDateAggregation(self, question_binary: Question):
        question_binary.open_time = datetime(2022, 1, 1, tzinfo=dt_timezone.utc)
        joined_before = datetime(2020, 1, 1, tzinfo=dt_timezone.utc)
        timestep = datetime(2024, 1, 1, tzinfo=dt_timezone.utc)
        early_user = User.objects.create(
            username="early_user",
            date_joined=datetime(2015, 1, 1, tzinfo=dt_timezone.utc),
        )
        late_user = User.objects.create(
            username="late_user",
            date_joined=datetime(2025, 7, 1, tzinfo=dt_timezone.utc),
        )
        early_forecast = [0.65, 0.35]
        late_forecast = [0.2, 0.8]
        forecast_set = ForecastSet(
            forecasts_values=[late_forecast, early_forecast],
            timestep=timestep,
            forecaster_ids=[late_user.id, early_user.id],
            timesteps=[
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
                datetime(2023, 1, 1, tzinfo=dt_timezone.utc),
            ],
        )

        aggregation = JoinedBeforeDateAggregation(
            question=question_binary,
            all_forecaster_ids=[late_user.id, early_user.id],
            joined_before=joined_before,
        )
        new_aggregation = aggregation.calculate_aggregation_entry(forecast_set)

        assert new_aggregation
        assert new_aggregation.method == JoinedBeforeDateAggregation.method
        assert np.allclose(new_aggregation.forecast_values, early_forecast)
        assert new_aggregation.forecaster_count == 1
        assert new_aggregation.start_time == timestep


class TestGetAggregationHistoryCutoff:
    @pytest.mark.django_db
    def test_scheduled_close_cutoff_keeps_both_forecasters(
        self, question_binary: Question
    ):
        from unittest.mock import patch
        from questions.models import Forecast
        from utils.the_math.aggregations import get_aggregation_history

        open_time = datetime(2025, 1, 1, tzinfo=dt_timezone.utc)
        scheduled_close = datetime(2025, 6, 1, tzinfo=dt_timezone.utc)
        forecast_time = datetime(2025, 2, 1, tzinfo=dt_timezone.utc)
        fake_now = datetime(2025, 8, 1, tzinfo=dt_timezone.utc)
        forecast_a_end = datetime(2025, 7, 1, tzinfo=dt_timezone.utc)

        question_binary.open_time = open_time
        question_binary.scheduled_close_time = scheduled_close
        question_binary.actual_close_time = None
        question_binary.save()

        user_a = User.objects.create(username="cutoff_user_a")
        user_b = User.objects.create(username="cutoff_user_b")

        Forecast.objects.create(
            question=question_binary,
            author=user_a,
            probability_yes=0.4,
            start_time=forecast_time,
            end_time=forecast_a_end,
        )

        Forecast.objects.create(
            question=question_binary,
            author=user_b,
            probability_yes=0.6,
            start_time=forecast_time,
            end_time=None,
        )

        with patch("utils.the_math.aggregations.timezone.now", return_value=fake_now):
            result = get_aggregation_history(
                question=question_binary,
                aggregation_methods=["recency_weighted"],
                include_future=False,
                minimize=False,
            )

        aggregations = result["recency_weighted"]
        # There should be exactly one aggregate forecast with no end time
        # and both forecasters active
        assert len(aggregations) == 1
        assert aggregations[0].end_time is None
        assert aggregations[0].forecaster_count == 2


def test_aggregation_forecast_loads_skip_unused_columns(question_binary):
    forecast_time = datetime(2025, 2, 1, tzinfo=dt_timezone.utc)
    for username in ["loader_a", "loader_b"]:
        Forecast.objects.create(
            question=question_binary,
            author=User.objects.create(username=username),
            probability_yes=0.4,
            start_time=forecast_time,
        )

    with CaptureQueriesContext(connection) as ctx:
        get_aggregation_history(question_binary, [AggregationMethod.RECENCY_WEIGHTED])
        get_aggregations_at_time(
            question_binary, forecast_time, [AggregationMethod.RECENCY_WEIGHTED]
        )

    selects = [
        q["sql"].split(" FROM ")[0]
        for q in ctx.captured_queries
        if 'FROM "questions_forecast"' in q["sql"]
    ]
    assert len(selects) == 2
    assert not [s for s in selects if '"users_user".' in s or "distribution" in s]
