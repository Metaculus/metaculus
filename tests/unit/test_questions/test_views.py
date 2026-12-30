import json  # Add this import at the top
from datetime import timedelta, datetime
from datetime import timezone as dt_timezone
from unittest.mock import patch

import numpy as np
import pytest
from django.utils import timezone
from freezegun import freeze_time
from rest_framework.exceptions import ValidationError
from rest_framework.reverse import reverse

from posts.models import Post
from projects.models import Project
from questions.models import Forecast, Question, UserForecastNotification
from questions.serializers.common import (
    ForecastWriteSerializer,
    MyForecastSerializer,
    QuestionSerializer,
)
from questions.services.lifecycle import resolve_question
from questions.types import OptionsHistoryType
from questions.tasks import check_and_schedule_forecast_widrawal_due_notifications
from tests.unit.test_auth.factories import open_tournament_post
from tests.unit.test_posts.conftest import *  # noqa
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import create_conditional, create_question
from tests.unit.test_users.factories import factory_user
from users.constants import ApiForecastingAccess
from users.models import User


class TestQuestionForecast:
    url = reverse("create-forecast")

    @pytest.mark.parametrize(
        "props",
        [
            {"probability_yes": 0.5},
            {"probability_yes": 0.5, "continuous_cdf": None},
            {"probability_yes": 0.1},
            {"probability_yes": 0.9},
            {"probability_yes": 0.001},
            {"probability_yes": 0.999},
            {"probability_yes": 0.54321},
        ],
    )
    def test_forecast_binary(self, post_binary_public, user1, user1_client, props):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_binary_public.question.id, **props}]),
            content_type="application/json",
        )
        assert response.status_code == 201
        forecast = Forecast.objects.filter(
            question=post_binary_public.question, author=user1
        ).first()
        assert forecast
        assert forecast.probability_yes == props.get("probability_yes")

    @pytest.mark.parametrize(
        "props",
        [
            {"probability_yes": 0},
            {"probability_yes": 1},
            {"probability_yes": -1},
            {"probability_yes": 2},
            {"probability_yes": 0.0000001},
            {"probability_yes": 0.9999999},
            {"probability_yes_per_category": {"a": 0.1, "b": 0.2, "c": 0.3, "d": 0.4}},
            {"continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0]},
            {"probability_yes": 0.5, "continuous_cdf": []},
            {
                "probability_yes": 0.5,
                "probability_yes_per_category": {
                    "a": 0.1,
                    "b": 0.2,
                    "c": 0.3,
                    "d": 0.4,
                },
                "continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0],
            },
        ],
    )
    def test_forecast_binary_invalid(self, post_binary_public, user1_client, props):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_binary_public.question.id, **props}]),
            content_type="application/json",
        )
        assert response.status_code == 400

    @freeze_time("2025-01-01")
    @pytest.mark.parametrize(
        "options_history,forecast_props,expected",
        [
            (
                [("0001-01-01T00:00:00", ["a", "other"])],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "other": 0.4,
                    },
                    "end_time": "2026-01-01",
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, 0.4],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                ],
            ),  # simple path
            (
                [("0001-01-01T00:00:00", ["a", "b", "other"])],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "b": 0.15,
                        "other": 0.25,
                    },
                    "end_time": "2026-01-01",
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, 0.25],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                ],
            ),  # simple path 3 options
            (
                [
                    ("0001-01-01T00:00:00", ["a", "b", "other"]),
                    (datetime(2024, 1, 1).isoformat(), ["a", "other"]),
                ],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "other": 0.4,
                    },
                    "end_time": "2026-01-01",
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, None, 0.4],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                ],
            ),  # option deletion
            (
                [
                    ("0001-01-01T00:00:00", ["a", "b", "other"]),
                    (datetime(2024, 1, 1).isoformat(), ["a", "b", "c", "other"]),
                ],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "b": 0.15,
                        "c": 0.20,
                        "other": 0.05,
                    },
                    "end_time": "2026-01-01",
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, 0.20, 0.05],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                ],
            ),  # option addition
            (
                [
                    ("0001-01-01T00:00:00", ["a", "b", "other"]),
                    (datetime(2026, 1, 1).isoformat(), ["a", "b", "c", "other"]),
                ],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "b": 0.15,
                        "c": 0.20,
                        "other": 0.05,
                    },
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, None, 0.25],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, 0.20, 0.05],
                        start_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=None,
                        source=Forecast.SourceChoices.AUTOMATIC,
                    ),
                ],
            ),  # forecasting during a grace period
            (
                [
                    ("0001-01-01T00:00:00", ["a", "b", "other"]),
                    (datetime(2026, 1, 1).isoformat(), ["a", "b", "c", "other"]),
                ],
                {
                    "probability_yes_per_category": {
                        "a": 0.6,
                        "b": 0.15,
                        "c": 0.20,
                        "other": 0.05,
                    },
                    "end_time": "2027-01-01",
                },
                [
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, None, 0.25],
                        start_time=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.API,
                    ),
                    Forecast(
                        probability_yes_per_category=[0.6, 0.15, 0.20, 0.05],
                        start_time=datetime(2026, 1, 1, tzinfo=dt_timezone.utc),
                        end_time=datetime(2027, 1, 1, tzinfo=dt_timezone.utc),
                        source=Forecast.SourceChoices.AUTOMATIC,
                    ),
                ],
            ),  # forecasting during a grace period with end time
        ],
    )
    def test_forecast_multiple_choice(
        self,
        post_multiple_choice_public: Post,
        user1: User,
        user1_client,
        options_history: OptionsHistoryType,
        forecast_props: dict,
        expected: list[Forecast],
    ):
        question = post_multiple_choice_public.question
        question.options_history = options_history
        question.options = options_history[-1][1]
        question.save()
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": question.id, **forecast_props}]),
            content_type="application/json",
        )
        assert response.status_code == 201
        forecasts = Forecast.objects.filter(
            question=post_multiple_choice_public.question,
            author=user1,
        ).order_by("start_time")
        assert len(forecasts) == len(expected)
        for f, e in zip(forecasts, expected):
            assert f.start_time == e.start_time
            assert f.end_time == e.end_time
            assert f.probability_yes_per_category == e.probability_yes_per_category
            assert f.source == e.source

    @pytest.mark.parametrize(
        "props",
        [
            {"probability_yes_per_category": {"a": 0, "b": 0.2, "c": 0.3, "d": 0.5}},
            {"probability_yes_per_category": {"a": 0.2, "b": 0.2, "c": 0.3, "d": 0.4}},
            {"probability_yes_per_category": {"a": 0.1, "b": 0.2, "c": 0.7}},
            {"probability_yes_per_category": {}},
            {"probability_yes_per_category": [0.1, 0.2, 0.3, 0.4]},
            {"probability_yes_per_category": {"a": -0.1, "b": 0.4, "c": 0.3, "d": 0.4}},
            {"probability_yes": 0.5},
            {"continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0]},
            {
                "probability_yes_per_category": {
                    "a": 0.1,
                    "b": 0.2,
                    "c": 0.3,
                    "d": 0.4,
                },
                "continuous_cdf": [],
            },
            {
                "probability_yes": 0.5,
                "probability_yes_per_category": {
                    "a": 0.1,
                    "b": 0.2,
                    "c": 0.3,
                    "d": 0.4,
                },
                "continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0],
            },
        ],
    )
    def test_forecast_multiple_choice_invalid(
        self, post_multiple_choice_public, user1_client, props
    ):
        response = user1_client.post(
            self.url,
            data=json.dumps(
                [{"question": post_multiple_choice_public.question.id, **props}]
            ),
            content_type="application/json",
        )
        assert response.status_code == 400

    @pytest.mark.parametrize(
        "props",
        [
            {"continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0]},
        ],
    )
    def test_forecast_numeric(self, post_numeric_public, user1, user1_client, props):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_numeric_public.question.id, **props}]),
            content_type="application/json",
        )
        assert response.status_code == 201
        forecast = Forecast.objects.filter(
            question=post_numeric_public.question, author=user1
        ).first()
        assert forecast
        assert forecast.continuous_cdf == props.get("continuous_cdf")

    @pytest.mark.parametrize(
        "props",
        [
            {"continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0]},
        ],
    )
    def test_forecast_discrete(self, post_discrete_public, user1, user1_client, props):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_discrete_public.question.id, **props}]),
            content_type="application/json",
        )
        assert response.status_code == 201
        forecast = Forecast.objects.filter(
            question=post_discrete_public.question, author=user1
        ).first()
        assert forecast
        assert forecast.continuous_cdf == props.get("continuous_cdf")

    @pytest.mark.parametrize(
        "props",
        [
            {"continuous_cdf": [0.1, 0.2, 0.5, 0.8, 1.0]},
            {"continuous_cdf": [0, 0.2, 0.5, 0.8, 0.9]},
            {"continuous_cdf": [0, 0.5, 0.5, 0.5, 1.0]},
            {"continuous_cdf": [0, 0.5, 1.0]},
            {"continuous_cdf": [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0]},
            {"continuous_cdf": [0.5]},
            {"continuous_cdf": None},
            {"probability_yes": 0.5},
            {"probability_yes_per_category": {"a": 0.1, "b": 0.2, "c": 0.3, "d": 0.4}},
            {
                "probability_yes": 0.5,
                "probability_yes_per_category": {
                    "a": 0.1,
                    "b": 0.2,
                    "c": 0.3,
                    "d": 0.4,
                },
                "continuous_cdf": [0, 0.2, 0.5, 0.8, 1.0],
            },
        ],
    )
    def test_forecast_numeric_invalid(self, post_numeric_public, user1_client, props):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_numeric_public.question.id, **props}]),
            content_type="application/json",
        )
        assert response.status_code == 400

    @pytest.mark.parametrize("open_lower_bound", [False, True])
    def test_forecast_numeric_empty_cdf(
        self, post_numeric_public, user1_client, open_lower_bound
    ):
        post_numeric_public.question.open_lower_bound = open_lower_bound
        post_numeric_public.question.save()
        response = user1_client.post(
            self.url,
            data=json.dumps(
                [{"question": post_numeric_public.question.id, "continuous_cdf": []}]
            ),
            content_type="application/json",
        )
        assert response.status_code == 400
        assert "empty" in str(response.data).lower()

    @pytest.mark.parametrize("open_lower_bound", [False, True])
    @pytest.mark.parametrize("empty_cdf", [[], np.array([])])
    def test_continuous_validation_rejects_empty_cdf(
        self, post_numeric_public, open_lower_bound, empty_cdf
    ):
        post_numeric_public.question.open_lower_bound = open_lower_bound
        post_numeric_public.question.save()
        with pytest.raises(ValidationError):
            ForecastWriteSerializer().continuous_validation(
                empty_cdf, post_numeric_public.question
            )

    def test_continuous_validation_accepts_numpy_array(self, post_numeric_public):
        cdf = np.array([0.0, 0.2, 0.5, 0.8, 1.0])
        result = ForecastWriteSerializer().continuous_validation(
            cdf, post_numeric_public.question
        )
        assert result == [0.0, 0.2, 0.5, 0.8, 1.0]

    def test_my_forecast_serializer_handles_empty_cdf(self, post_binary_public, user1):
        forecast = Forecast.objects.create(
            question=post_binary_public.question,
            post=post_binary_public,
            author=user1,
            probability_yes=0.5,
            continuous_cdf=[],
            start_time=timezone.now(),
        )
        data = MyForecastSerializer(forecast).data
        assert data["interval_lower_bounds"] is None
        assert data["centers"] is None
        assert data["interval_upper_bounds"] is None

    @pytest.mark.parametrize(
        "status_code, q_props, f_props",
        [
            (
                201,
                {},
                {"continuous_cdf": [0.0, 0.2, 0.5, 0.8, 1.0]},
            ),
            (
                400,
                {"open_lower_bound": True},
                {"continuous_cdf": [0.0, 0.2, 0.5, 0.8, 1.0]},
            ),
            (
                201,
                {"open_lower_bound": True},
                {"continuous_cdf": [0.1, 0.2, 0.5, 0.8, 1.0]},
            ),
            (
                400,
                {},
                {"continuous_cdf": [0.1, 0.2, 0.5, 0.8, 1.0]},
            ),
            (
                201,
                {"open_upper_bound": True},
                {"continuous_cdf": [0.0, 0.2, 0.5, 0.8, 0.9]},
            ),
            (
                400,
                {},
                {"continuous_cdf": [0.0, 0.2, 0.5, 0.8, 0.9]},
            ),
            (
                201,
                {"inbound_outcome_count": 3},
                {"continuous_cdf": [0.0, 0.2, 0.5, 1.0]},
            ),
            (
                400,
                {"inbound_outcome_count": 3},
                {"continuous_cdf": [0.0, 0.2, 0.5, 0.8, 1.0]},
            ),
        ],
    )
    def test_forecast_numeric_boundary_test(
        self, post_numeric_public, user1_client, status_code, q_props, f_props
    ):
        for key, value in q_props.items():
            setattr(post_numeric_public.question, key, value)
        post_numeric_public.question.save()
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": post_numeric_public.question.id, **f_props}]),
            content_type="application/json",
        )
        assert response.status_code == status_code


class TestForecastResolvedQuestion:
    @pytest.fixture(
        params=["create-forecast", "bulk-forecast-comment", "oldapi-create-forecast"]
    )
    def forecast(self, request, user1_client):
        def f(question):
            forecasts = [{"question": question.id, "probability_yes": 0.9}]
            args, data = {
                "create-forecast": ([], forecasts),
                "bulk-forecast-comment": ([], {"forecasts": forecasts}),
                "oldapi-create-forecast": ([question.post_id], {"prediction": 0.9}),
            }[request.param]

            return user1_client.post(
                reverse(request.param, args=args), data, format="json"
            )

        return f

    @pytest.mark.parametrize(
        "resolution, is_accepted",
        [(None, True), ("", True), ("yes", False), ("annulled", False)],
    )
    def test_resolution(self, forecast, resolution, is_accepted):
        question = open_tournament_post().question
        # Skips `save`, which turns an empty resolution into null
        Question.objects.filter(pk=question.pk).update(
            resolution=resolution, actual_close_time=question.scheduled_close_time
        )

        response = forecast(question)

        assert question.user_forecasts.exists() == is_accepted
        if is_accepted:
            assert response.status_code == 201
        else:
            assert "already closed to forecasting" in str(response.data)

    def test_resolved_conditional_branch(self, user1_client):
        now = timezone.now()
        condition, child, question_yes, question_no = (
            create_question(
                question_type=Question.QuestionType.BINARY,
                open_time=now - timedelta(days=1),
                scheduled_close_time=now + timedelta(days=1),
                scheduled_resolve_time=now + timedelta(days=1),
            )
            for _ in range(4)
        )
        factory_post(question=condition)
        factory_post(question=child)
        factory_post(
            conditional=create_conditional(
                condition=condition,
                condition_child=child,
                question_yes=question_yes,
                question_no=question_no,
            )
        )

        resolve_question(condition, "yes", now)
        resolve_question(child, "yes", now)

        question_yes.refresh_from_db()
        assert question_yes.resolution == "yes"
        assert question_yes.actual_close_time > now

        response = user1_client.post(
            reverse("create-forecast"),
            [{"question": question_yes.id, "probability_yes": 0.9}],
            format="json",
        )

        assert "already closed to forecasting" in str(response.data)
        assert not question_yes.user_forecasts.exists()


class TestFirstProjectForecast:
    def _forecast(self, client, post, is_internal=True):
        with patch("questions.views.is_internal_request", return_value=is_internal):
            response = client.post(
                reverse("create-forecast"),
                [{"question": post.question_id, "probability_yes": 0.5}],
                format="json",
            )
        assert response.status_code == 201
        return response.data["first_forecast_project_ids"]

    def test_reports_each_project_once(self, user1_client):
        community = factory_project(
            type=Project.ProjectTypes.COMMUNITY, default_permission="forecaster"
        )
        hidden = factory_project(
            type=Project.ProjectTypes.TOURNAMENT, default_permission=None
        )
        category = factory_project(type=Project.ProjectTypes.CATEGORY)
        first = open_tournament_post(projects=[category, hidden])
        second = open_tournament_post(
            default_project=first.default_project, projects=[community]
        )

        assert self._forecast(user1_client, first) == [first.default_project_id]
        assert self._forecast(user1_client, first) == []
        assert self._forecast(user1_client, second) == [community.pk]

    def test_skips_api_forecasts(self, user1, user1_client):
        user1.api_forecasting_access = ApiForecastingAccess.ENABLED
        user1.save(update_fields=["api_forecasting_access"])

        assert not self._forecast(
            user1_client, open_tournament_post(), is_internal=False
        )


class TestForecastHiddenQuestions:
    url = reverse("create-forecast")

    @pytest.mark.parametrize(
        "props",
        [
            {"probability_yes": 0.5},
            # Would reveal the question type and options if validated as visible
            {"probability_yes_per_category": {"x": 0.5, "y": 0.5}},
            {"probability_yes_per_category": {"a": 0.25, "b": 0.75}},
        ],
    )
    def test_hidden_question_looks_missing(self, user1_client, props):
        hidden = create_question(
            question_type=Question.QuestionType.MULTIPLE_CHOICE,
            options=["a", "b"],
            options_history=[("0001-01-01T00:00:00", ["a", "b"])],
            open_time=datetime(2000, 1, 1, tzinfo=dt_timezone.utc),
            scheduled_close_time=datetime(3000, 1, 1, tzinfo=dt_timezone.utc),
        )
        factory_post(
            question=hidden,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT, default_permission=None
            ),
        )
        missing_id = hidden.id + 1000

        bodies = []
        for question_id in (hidden.id, missing_id):
            response = user1_client.post(
                self.url,
                data=json.dumps([{"question": question_id, **props}]),
                content_type="application/json",
            )
            assert response.status_code == 400
            bodies.append(response.content.decode().replace(str(question_id), "<id>"))

        assert bodies[0] == bodies[1]
        assert not Forecast.objects.filter(question=hidden).exists()

    def test_withdraw_hidden_question_looks_missing(self, user1_client):
        hidden = create_question(question_type=Question.QuestionType.BINARY)
        factory_post(
            question=hidden,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT, default_permission=None
            ),
        )

        bodies = []
        for question_id in (hidden.id, hidden.id + 1000):
            response = user1_client.post(
                reverse("create-withdraw"),
                data=json.dumps([{"question": question_id}]),
                content_type="application/json",
            )
            assert response.status_code == 400
            bodies.append(response.content.decode().replace(str(question_id), "<id>"))

        assert bodies[0] == bodies[1]


class TestApiForecastingRestriction:
    forecast_url = reverse("create-forecast")
    withdraw_url = reverse("create-withdraw")

    @staticmethod
    def _forecast_payload(question_id):
        return json.dumps([{"question": question_id, "probability_yes": 0.5}])

    @pytest.mark.parametrize(
        "is_bot, access, expected_status, expected_access",
        [
            # Non-bot DISABLED: blocked, and the first attempt flips to PENDING.
            (
                False,
                ApiForecastingAccess.DISABLED,
                403,
                ApiForecastingAccess.PENDING,
            ),
            # Non-bot PENDING: blocked, stays PENDING.
            (
                False,
                ApiForecastingAccess.PENDING,
                403,
                ApiForecastingAccess.PENDING,
            ),
            # Non-bot ENABLED: allowed.
            (
                False,
                ApiForecastingAccess.ENABLED,
                201,
                ApiForecastingAccess.ENABLED,
            ),
            (
                True,
                ApiForecastingAccess.ENABLED,
                201,
                ApiForecastingAccess.ENABLED,
            ),
        ],
    )
    def test_api_forecast_access(
        self,
        post_binary_public,
        create_client_for_user,
        is_bot,
        access,
        expected_status,
        expected_access,
    ):
        user = factory_user(is_bot=is_bot, api_forecasting_access=access)
        client = create_client_for_user(user)
        response = client.post(
            self.forecast_url,
            data=self._forecast_payload(post_binary_public.question.id),
            content_type="application/json",
        )
        assert response.status_code == expected_status
        if expected_status == 403:
            assert response.json()["code"] == "api_forecasting_not_enabled"
        assert Forecast.objects.filter(author=user).exists() == (expected_status == 201)
        user.refresh_from_db()
        assert user.api_forecasting_access == expected_access

    def test_oldapi_forecast_blocked_for_disabled_non_bot(
        self, post_binary_public, create_client_for_user
    ):
        user = factory_user(api_forecasting_access=ApiForecastingAccess.DISABLED)
        client = create_client_for_user(user)
        response = client.post(
            reverse("oldapi-create-forecast", args=[post_binary_public.id]),
            data=json.dumps({"prediction": 0.5}),
            content_type="application/json",
        )
        assert response.status_code == 403
        assert not Forecast.objects.filter(author=user).exists()

    def test_ui_forecast_not_restricted_for_disabled_non_bot(
        self, post_binary_public, create_client_for_user
    ):
        user = factory_user(api_forecasting_access=ApiForecastingAccess.DISABLED)
        client = create_client_for_user(user)
        with patch("questions.views.is_internal_request", return_value=True):
            response = client.post(
                self.forecast_url,
                data=self._forecast_payload(post_binary_public.question.id),
                content_type="application/json",
            )
        assert response.status_code == 201
        user.refresh_from_db()
        assert user.api_forecasting_access == ApiForecastingAccess.DISABLED


class TestQuestionWithdraw:
    url = reverse("create-withdraw")

    def test_withdraw_forecast(
        self, question_binary_with_forecast_user_1, user1_client
    ):
        response = user1_client.post(
            self.url,
            data=json.dumps([{"question": question_binary_with_forecast_user_1.id}]),
            content_type="application/json",
        )
        assert response.status_code == 201

    def test_withdraw_forecast_no_forecast_is_noop(
        self, question_binary_with_forecast_user_1, user2, user2_client
    ):
        # Withdrawing for a question the user never forecasted on is a no-op
        # so that bulk "withdraw all" works across mixed groups containing
        # questions the user did not forecast on (e.g. resolved siblings).
        response = user2_client.post(
            self.url,
            data=json.dumps([{"question": question_binary_with_forecast_user_1.id}]),
            content_type="application/json",
        )
        assert response.status_code == 201
        assert not Forecast.objects.filter(
            question=question_binary_with_forecast_user_1,
            author=user2,
        ).exists()


class TestQuestionResolve:
    def test_resolve_binary(self, post_binary_public, user_admin_client):
        url = reverse("question-resolve", args=[post_binary_public.question.id])
        payload = {
            "resolution": "yes",
            "actual_resolve_time": datetime.max.strftime("%Y-%m-%dT%H:%M:%S"),
        }
        response = user_admin_client.post(url, data=payload, format="json")
        assert response.status_code == 200
        question = Question.objects.get(id=post_binary_public.question.id)
        assert question.resolution == "yes"
        assert question.actual_close_time
        assert question.actual_resolve_time
        assert question.resolution_set_time
        post = question.get_post()
        assert post.resolved
        assert post.status == Post.PostStatusChange.RESOLVED
        assert post.actual_close_time

        # Ensure we can't trigger resolution again
        response = user_admin_client.post(url, data=payload, format="json")
        assert response.status_code == 400

    def test_resolve_multiple_choice(
        self, post_multiple_choice_public, user_admin_client
    ):
        url = reverse(
            "question-resolve", args=[post_multiple_choice_public.question.id]
        )
        response = user_admin_client.post(
            url,
            data=json.dumps(
                {
                    "resolution": "a",
                    "actual_resolve_time": datetime.max.strftime("%Y-%m-%dT%H:%M:%S"),
                }
            ),
            content_type="application/json",
        )
        assert response.status_code == 200
        question = Question.objects.get(id=post_multiple_choice_public.question.id)
        assert question.resolution == "a"
        assert question.actual_close_time
        assert question.actual_resolve_time
        assert question.resolution_set_time
        post = question.get_post()
        assert post.resolved
        assert post.status == Post.PostStatusChange.RESOLVED
        assert post.actual_close_time

    @pytest.mark.parametrize(
        "status_code, q_props, resolution",
        [
            (
                200,
                {
                    "type": Question.QuestionType.NUMERIC,
                    "range_min": 10,
                    "range_max": 13,
                },
                "10",
            ),
            (
                200,
                {
                    "type": Question.QuestionType.DISCRETE,
                    "range_min": 9.5,
                    "range_max": 13.5,
                },
                "11",
            ),
            (
                200,
                {
                    "type": Question.QuestionType.DATE,
                    "range_min": datetime(2020, 1, 1).timestamp(),
                    "range_max": datetime(2025, 1, 1).timestamp(),
                },
                datetime(2021, 1, 1, tzinfo=dt_timezone.utc).strftime(
                    "%Y-%m-%dT%H:%M:%S"
                ),
            ),
            (  # fail at resolving below closed lower bound
                400,
                {
                    "type": Question.QuestionType.NUMERIC,
                    "range_min": 10,
                    "range_max": 13,
                    "open_lower_bound": False,
                    "open_upper_bound": False,
                },
                "9",
            ),
            (  # succeed at resolving below open lower bound
                200,
                {
                    "type": Question.QuestionType.NUMERIC,
                    "range_min": 10,
                    "range_max": 13,
                    "open_lower_bound": True,
                    "open_upper_bound": True,
                },
                "9",
            ),
            (  # fail at resolving above closed upper bound
                400,
                {
                    "type": Question.QuestionType.NUMERIC,
                    "range_min": 10,
                    "range_max": 13,
                    "open_lower_bound": False,
                    "open_upper_bound": False,
                },
                "14",
            ),
            (  # succeed at resolving above open upper bound
                200,
                {
                    "type": Question.QuestionType.NUMERIC,
                    "range_min": 10,
                    "range_max": 13,
                    "open_lower_bound": True,
                    "open_upper_bound": True,
                },
                "14",
            ),
        ],
    )
    def test_resolve_continuous(
        self, post_numeric_public, user_admin_client, status_code, q_props, resolution
    ):
        for key, value in q_props.items():
            setattr(post_numeric_public.question, key, value)
        post_numeric_public.question.save()
        url = reverse("question-resolve", args=[post_numeric_public.question.id])
        response = user_admin_client.post(
            url,
            data=json.dumps(
                {
                    "resolution": resolution,
                    "actual_resolve_time": datetime.max.strftime("%Y-%m-%dT%H:%M:%S"),
                }
            ),
            content_type="application/json",
        )
        assert response.status_code == status_code

    NUMERIC = {
        "type": Question.QuestionType.NUMERIC,
        "range_min": 0,
        "range_max": 100,
        "open_lower_bound": False,
        "open_upper_bound": False,
    }

    @pytest.mark.parametrize(
        "status_code, q_props, resolution, lower, upper",
        [
            (200, NUMERIC, "5", "4.5", "5.5"),
            (200, NUMERIC, "0", "0", "0.5"),  # bounds may sit on the range ends
            (200, NUMERIC, "100", "99.5", "100"),
            (400, NUMERIC, "0", "-0.5", "0.5"),  # bounds outside the range
            (400, NUMERIC, "100", "99.5", "100.5"),
            (  # open bounds don't widen the allowed range
                400,
                {**NUMERIC, "open_upper_bound": True},
                "100",
                "99.5",
                "100.5",
            ),
            (200, NUMERIC, "5", "5", "6"),  # resolution may sit on a bound
            (400, NUMERIC, "5", "4.5", None),  # only one bound
            (400, NUMERIC, "5", "5.5", "6.5"),  # resolution outside the bounds
            (400, NUMERIC, "5", "5", "5"),  # zero width
            (400, NUMERIC, "0", "-1", "0"),  # no overlap with the range
            (400, NUMERIC, "5", "abc", "6"),
            (400, NUMERIC, "annulled", "4.5", "5.5"),
            (
                400,
                {**NUMERIC, "open_upper_bound": True},
                "above_upper_bound",
                "100",
                "101",
            ),
            (  # outside the range, through an open bound
                400,
                {**NUMERIC, "open_upper_bound": True},
                "105",
                "104.5",
                "105.5",
            ),
            (
                400,
                {**NUMERIC, "type": Question.QuestionType.DISCRETE},
                "5",
                "4.5",
                "5.5",
            ),
            (
                200,
                {
                    "type": Question.QuestionType.DATE,
                    "range_min": datetime(
                        2020, 1, 1, tzinfo=dt_timezone.utc
                    ).timestamp(),
                    "range_max": datetime(
                        2025, 1, 1, tzinfo=dt_timezone.utc
                    ).timestamp(),
                    "open_lower_bound": False,
                    "open_upper_bound": False,
                },
                "2021-03-15T00:00:00Z",
                "2021-03-01T00:00:00Z",
                "2021-04-01T00:00:00Z",
            ),
        ],
    )
    def test_resolve_with_bounds(
        self,
        post_numeric_public,
        user_admin_client,
        status_code,
        q_props,
        resolution,
        lower,
        upper,
    ):
        question = post_numeric_public.question
        for key, value in q_props.items():
            setattr(question, key, value)
        question.save()
        url = reverse("question-resolve", args=[question.id])
        payload = {
            "resolution": resolution,
            "actual_resolve_time": datetime.max.strftime("%Y-%m-%dT%H:%M:%S"),
            "resolution_lower_bound": lower,
            "resolution_upper_bound": upper,
        }
        response = user_admin_client.post(
            url, data=json.dumps(payload), content_type="application/json"
        )
        assert response.status_code == status_code
        question.refresh_from_db()
        if status_code == 200:
            assert question.resolution_lower_bound is not None
            assert question.resolution_upper_bound is not None
        else:
            assert question.resolution is None
            assert question.resolution_lower_bound is None

    def test_bounds_in_api_and_cleared_on_unresolve(
        self, post_numeric_public, user_admin_client
    ):
        question = post_numeric_public.question
        for key, value in self.NUMERIC.items():
            setattr(question, key, value)
        question.save()
        response = user_admin_client.post(
            reverse("question-resolve", args=[question.id]),
            data=json.dumps(
                {
                    "resolution": "5",
                    "actual_resolve_time": datetime.max.strftime("%Y-%m-%dT%H:%M:%S"),
                    "resolution_lower_bound": "4.5",
                    "resolution_upper_bound": "5.5",
                }
            ),
            content_type="application/json",
        )
        assert response.status_code == 200
        question.refresh_from_db()
        assert question.resolution == "5.0"
        assert question.resolution_lower_bound == "4.5"
        assert question.resolution_upper_bound == "5.5"

        data = QuestionSerializer(question).data
        assert data["resolution"] == "5.0"
        assert data["resolution_lower_bound"] == "4.5"
        assert data["resolution_upper_bound"] == "5.5"

        response = user_admin_client.post(
            reverse("question-unresolve", args=[question.id])
        )
        assert response.status_code == 200
        question.refresh_from_db()
        assert question.resolution is None
        assert question.resolution_lower_bound is None
        assert question.resolution_upper_bound is None


class TestQuestionForecastAutoWithdrawal:
    create_forecast_url = reverse("create-forecast")
    withdraw_forecast_url = reverse("create-withdraw")

    @staticmethod
    def build_forecast_data(question_id, forecast_end_time):
        return [
            {
                "question": question_id,
                "continuous_cdf": None,
                "probability_yes": 0.8,
                "probability_yes_per_category": None,
                "distribution_input": None,
                "end_time": (
                    forecast_end_time.isoformat() if forecast_end_time else None
                ),
            }
        ]

    def test_simple_forecast_auto_withdrawal(
        self, transactional_db, user1, user2, user1_client, user2_client, await_queue
    ):
        question_binary = create_question(
            question_type=Question.QuestionType.BINARY,
            open_time=timezone.now() - timedelta(days=1),
            scheduled_close_time=timezone.now() + timedelta(days=1),
        )

        question_binary.open_time = timezone.now() - timedelta(days=1)
        post = factory_post(question=question_binary)

        question_binary.user_forecasts.create(
            author=user1,
            probability_yes=0.6,
            start_time=timezone.now() - timedelta(days=1),
        )

        user1_forecast_end_time = timezone.now() + timedelta(days=1)
        response = user1_client.post(
            self.create_forecast_url,
            data=json.dumps(
                self.build_forecast_data(question_binary.id, user1_forecast_end_time)
            ),
            content_type="application/json",
        )
        assert response.status_code == 201

        await_queue()

        # Verify through the question details endpoint
        detail_url = reverse("post-detail", kwargs={"pk": post.id})
        response = user1_client.get(detail_url + "?with_cp=true")
        assert response.status_code == 200

        user_prediction = response.data["question"]["my_forecasts"]["latest"]
        assert user_prediction["end_time"] == user1_forecast_end_time.timestamp()

        community_prediction = response.data["question"]["aggregations"][
            "recency_weighted"
        ]["latest"]
        assert community_prediction["end_time"] == user1_forecast_end_time.timestamp()

        # User two creates a forecast
        response = user2_client.post(
            self.create_forecast_url,
            data=json.dumps(self.build_forecast_data(question_binary.id, None)),
            content_type="application/json",
        )
        assert response.status_code == 201
        await_queue()

        # Verify through the question details endpoint
        detail_url = reverse("post-detail", kwargs={"pk": post.id})
        response = user2_client.get(detail_url + "?with_cp=true")
        assert response.status_code == 200

        user_prediction = response.data["question"]["my_forecasts"]["latest"]
        assert user_prediction["end_time"] is None

    def test_forecast_auto_withdrawal_notification(
        self, transactional_db, user1, user2, user1_client, user2_client
    ):
        question1 = create_question(
            question_type=Question.QuestionType.BINARY,
            open_time=timezone.now() - timedelta(days=1),
            scheduled_close_time=timezone.now() + timedelta(days=200),
            scheduled_resolve_time=timezone.now() + timedelta(days=200),
        )

        question2 = create_question(
            question_type=Question.QuestionType.BINARY,
            open_time=timezone.now() - timedelta(days=1),
            scheduled_close_time=timezone.now() + timedelta(days=29),
            scheduled_resolve_time=timezone.now() + timedelta(days=29),
        )
        post1 = factory_post(question=question1)
        post1.update_pseudo_materialized_fields()
        post2 = factory_post(question=question2)
        post2.update_pseudo_materialized_fields()
        base_time = timezone.now()

        with freeze_time(base_time):
            # Create forecasts with different lifetimes for user1
            # Long forecast (30 days) - should trigger 1 week before end
            user1_forecast1_end_time = base_time + timedelta(days=30)
            response = user1_client.post(
                self.create_forecast_url,
                data=json.dumps(
                    self.build_forecast_data(question1.id, user1_forecast1_end_time)
                ),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Short forecast (5 days) - should trigger 1 day before end
            user1_forecast2_end_time = base_time + timedelta(days=5)
            response = user1_client.post(
                self.create_forecast_url,
                data=json.dumps(
                    self.build_forecast_data(question2.id, user1_forecast2_end_time)
                ),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Create forecasts for user2
            # Long forecast (25 days) - should trigger 1 week before end
            user2_forecast1_end_time = base_time + timedelta(days=25)
            response = user2_client.post(
                self.create_forecast_url,
                data=json.dumps(
                    self.build_forecast_data(question1.id, user2_forecast1_end_time)
                ),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Short forecast (3 days) - should trigger 1 day before end
            user2_forecast2_end_time = base_time + timedelta(days=3)
            response = user2_client.post(
                self.create_forecast_url,
                data=json.dumps(
                    self.build_forecast_data(question2.id, user2_forecast2_end_time)
                ),
                content_type="application/json",
            )
            assert response.status_code == 201

        # Verify notifications were created with correct trigger times
        notifications = UserForecastNotification.objects.all()
        assert notifications.count() == 4

        # Check trigger times
        user1_q1_notification = UserForecastNotification.objects.get(
            user=user1, question=question1
        )
        user1_q2_notification = UserForecastNotification.objects.get(
            user=user1, question=question2
        )
        user2_q1_notification = UserForecastNotification.objects.get(
            user=user2, question=question1
        )
        user2_q2_notification = UserForecastNotification.objects.get(
            user=user2, question=question2
        )

        # Long forecasts should trigger 1 week before end
        assert user1_q1_notification.trigger_time == base_time + timedelta(
            days=23
        )  # 30 - 7
        assert user2_q1_notification.trigger_time == base_time + timedelta(
            days=18
        )  # 25 - 7

        # Short forecasts should trigger 1 day before end
        assert user1_q2_notification.trigger_time == base_time + timedelta(
            days=4
        )  # 5 - 1
        assert user2_q2_notification.trigger_time == base_time + timedelta(
            days=2
        )  # 3 - 1

        with patch(
            "questions.tasks.send_forecast_autowidrawal_notification"
        ) as mock_send:
            # Test 0: Freeze time after forecasts end, or questions are closed, no notifications should be sent
            # questions closed
            with freeze_time(base_time + timedelta(days=300)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()
                # No notifications should be sent yet
                mock_send.assert_not_called()

            # user's second forecasts withdrawn, but not their first forecasts.
            with freeze_time(base_time + timedelta(days=10)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()
                # No notifications should be sent yet
                mock_send.assert_not_called()

            # Test 1: Freeze time before any notifications should be sent
            with freeze_time(base_time + timedelta(days=1)):
                check_and_schedule_forecast_widrawal_due_notifications()

                # No notifications should be sent yet
                mock_send.reset_mock()
                mock_send.assert_not_called()

            # Test 2: Freeze time when user2's short forecast notification should be sent
            with freeze_time(base_time + timedelta(days=1, hours=1)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()

                # Should be called once for user2
                mock_send.assert_called_once()
                call_args = mock_send.call_args
                assert call_args[1]["user"].email == user2.email
                assert len(call_args[1]["posts_data"]) == 1
                assert call_args[1]["posts_data"][0]["title"] == question2.title

                # call one more time, no notifications should be sent again
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()
                mock_send.assert_not_called()

            # Test 3: Freeze time when user1's short forecast notification should be sent
            with freeze_time(base_time + timedelta(days=3, hours=1)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()

                # Should be called once for user1 (user2's notification already sent)
                mock_send.assert_called_once()
                call_args = mock_send.call_args
                assert call_args[1]["user"].email == user1.email
                assert len(call_args[1]["posts_data"]) == 1
                assert call_args[1]["posts_data"][0]["title"] == question2.title

            # Test 4: Freeze time when user2's long forecast notification should be sent
            with freeze_time(base_time + timedelta(days=17, hours=1)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()

                # Should be called once for user2
                mock_send.assert_called_once()
                call_args = mock_send.call_args
                assert call_args[1]["user"].email == user2.email
                assert len(call_args[1]["posts_data"]) == 1
                assert call_args[1]["posts_data"][0]["title"] == question1.title

            # Test 5: Freeze time when user1's long forecast notification should be sent
            with freeze_time(base_time + timedelta(days=22, hours=1)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()

                # Should be called once for user1
                mock_send.assert_called_once()
                call_args = mock_send.call_args
                assert call_args[1]["user"].email == user1.email
                assert len(call_args[1]["posts_data"]) == 1
                assert call_args[1]["posts_data"][0]["title"] == question1.title

            # Test 6: Verify no duplicate notifications are sent
            with freeze_time(base_time + timedelta(days=30)):
                mock_send.reset_mock()
                check_and_schedule_forecast_widrawal_due_notifications()

                # No more notifications should be sent (all already sent)
                mock_send.assert_not_called()

        # Verify all notifications have been marked as sent
        notifications = UserForecastNotification.objects.filter(email_sent=True)
        assert notifications.count() == 4

        # Test deletion of notifications when forecast is withdrawn
        with freeze_time(base_time + timedelta(days=1)):
            # Withdraw user1's forecast for question1 by creating a new forecast without end_time
            response = user1_client.post(
                self.withdraw_forecast_url,
                data=json.dumps([{"question": question1.id}]),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Notification should be deleted
            assert not UserForecastNotification.objects.filter(
                user=user1, question=question1
            ).exists()

            # Other notifications should still exist
            assert UserForecastNotification.objects.filter(
                user=user1, question=question2
            ).exists()
            assert UserForecastNotification.objects.filter(
                user=user2, question=question1
            ).exists()
            assert UserForecastNotification.objects.filter(
                user=user2, question=question2
            ).exists()

            # Withdraw user2's forecast for question2
            response = user2_client.post(
                self.withdraw_forecast_url,
                data=json.dumps([{"question": question2.id}]),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Notification for user2's question2 should be deleted
            assert not UserForecastNotification.objects.filter(
                user=user2, question=question2
            ).exists()

            # Withdraw user1's forecast for question2
            response = user1_client.post(
                self.withdraw_forecast_url,
                data=json.dumps([{"question": question2.id}]),
                content_type="application/json",
            )
            assert response.status_code == 201

            # Notification for user1's question2 should be deleted
            assert not UserForecastNotification.objects.filter(
                user=user1, question=question2
            ).exists()

            # Only user2's notification for question1 should remain
            assert UserForecastNotification.objects.filter(
                user=user2, question=question1
            ).exists()
            assert not UserForecastNotification.objects.filter(
                user=user1, question=question1
            ).exists()
            assert not UserForecastNotification.objects.filter(
                user=user1, question=question2
            ).exists()
            assert not UserForecastNotification.objects.filter(
                user=user2, question=question2
            ).exists()
