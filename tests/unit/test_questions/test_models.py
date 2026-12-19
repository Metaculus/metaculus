from datetime import timedelta

import pytest
from rest_framework import status
from rest_framework.reverse import reverse

from posts.models import Post
from projects.models import Project
from projects.services.common import get_site_main_project
from questions.models import Forecast, Question
from questions.services.common import update_leaderboards_for_question
from scoring.constants import LeaderboardScoreTypes
from scoring.models import Leaderboard
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import create_question, factory_forecast
from tests.unit.utils import datetime_aware


@pytest.mark.parametrize(
    "start_time,end_time,actual_close_time,include",
    [
        # After close time
        [datetime_aware(2025, 3, 1), None, None, False],
        # End time before opening
        [datetime_aware(2024, 12, 30), datetime_aware(2024, 12, 31), None, False],
        # Start time before open, end time after closure
        # Should be legit
        [datetime_aware(2024, 12, 31), datetime_aware(2025, 3, 1), None, True],
        # Just a normal forecast
        [datetime_aware(2025, 1, 15), None, None, True],
        # Just a normal forecast with end date after closure date
        [datetime_aware(2025, 1, 15), datetime_aware(2025, 3, 1), None, True],
        # Forecast after actual close date
        [datetime_aware(2025, 1, 15), None, datetime_aware(2025, 1, 14), False],
    ],
)
def test_filter_within_question_period(
    user1, conditional_1, start_time, end_time, actual_close_time, include
):
    question = create_question(
        question_type=Question.QuestionType.BINARY,
        open_time=datetime_aware(2025, 1, 1),
        scheduled_close_time=datetime_aware(2025, 2, 1),
        actual_close_time=actual_close_time,
    )
    factory_post(author=user1, question=question)

    f1 = factory_forecast(
        question=question, author=user1, start_time=start_time, end_time=end_time
    )

    assert (
        Forecast.objects.filter(id=f1.id).filter_within_question_period().exists()
        == include
    )


def test_initialize_multiple_choice_question():
    question = create_question(
        question_type=Question.QuestionType.MULTIPLE_CHOICE,
        options=["a", "b", "other"],
    )
    question.save()
    assert (
        question.options_history and question.options_history[0][1] == question.options
    )


@pytest.mark.parametrize(
    "scheduled_resolve_time,resolution_set_time,expected_window",
    [
        # Neither resolve time set: skips the 100-day resolve buffer check
        (
            None,
            None,
            (datetime_aware(2025, 1, 1), datetime_aware(2025, 5, 1)),
        ),
        # scheduled_resolve_time past 100-day buffer for Q1, within 2025 annual window
        (
            datetime_aware(2025, 9, 1),
            None,
            (datetime_aware(2025, 1, 1), datetime_aware(2026, 1, 1)),
        ),
        # resolution_set_time within buffer takes precedence over late scheduled_resolve_time
        (
            datetime_aware(2026, 9, 1),
            datetime_aware(2025, 6, 1),
            (datetime_aware(2025, 1, 1), datetime_aware(2025, 5, 1)),
        ),
        # scheduled_resolve_time past every window buffer (resolution_set_time is None)
        (
            datetime_aware(2026, 9, 1),
            None,
            None,
        ),
        # Both resolve times past every window buffer
        (
            datetime_aware(2026, 9, 1),
            datetime_aware(2026, 9, 1),
            None,
        ),
    ],
)
def test_get_global_leaderboard_dates_resolve_times(
    scheduled_resolve_time, resolution_set_time, expected_window
):
    gl_dates = [
        (datetime_aware(2025, 1, 1), datetime_aware(2026, 1, 1)),
        (datetime_aware(2025, 1, 1), datetime_aware(2025, 5, 1)),
    ]
    question = Question(
        type=Question.QuestionType.BINARY,
        open_time=datetime_aware(2025, 2, 1),
        scheduled_close_time=datetime_aware(2025, 4, 1) + timedelta(days=3),
        scheduled_resolve_time=scheduled_resolve_time,
        resolution_set_time=resolution_set_time,
    )

    assert question.get_global_leaderboard_dates(gl_dates=gl_dates) == expected_window


def test_post_create_global_leaderboard_without_resolve_time(user1_client):
    site_main = get_site_main_project()
    Leaderboard.objects.create(
        project=site_main,
        score_type=LeaderboardScoreTypes.PEER_GLOBAL,
        start_time=datetime_aware(2025, 1, 1),
        end_time=datetime_aware(2026, 1, 1),
    )

    response = user1_client.post(
        reverse("post-create"),
        {
            "title": "Question Without Resolve Time",
            "default_project": site_main.pk,
            "question": {
                "title": "Question Without Resolve Time",
                "description": "Question description",
                "type": "binary",
                "possibilities": {"type": "binary"},
                "open_time": "2025-02-01T00:00:00Z",
                "scheduled_close_time": "2025-06-01T00:00:00Z",
                "scheduled_resolve_time": None,
            },
        },
        format="json",
    )

    assert response.status_code == status.HTTP_201_CREATED
    post = Post.objects.get(pk=response.data["id"])
    assert post.projects.filter(
        type=Project.ProjectTypes.LEADERBOARD_TAG,
        slug="2025_leaderboard",
    ).exists()


def test_update_leaderboards_for_question_without_resolve_time(user1):
    site_main = get_site_main_project()
    leaderboard = Leaderboard.objects.create(
        project=site_main,
        score_type=LeaderboardScoreTypes.PEER_GLOBAL,
        start_time=datetime_aware(2025, 1, 1),
        end_time=datetime_aware(2026, 1, 1),
    )
    question = create_question(
        question_type=Question.QuestionType.BINARY,
        open_time=datetime_aware(2025, 2, 1),
        scheduled_close_time=datetime_aware(2025, 6, 1),
        scheduled_resolve_time=None,
        resolution_set_time=None,
    )
    factory_post(
        author=user1,
        question=question,
        default_project=site_main,
        curation_status=Post.CurationStatus.APPROVED,
        published_at=datetime_aware(2025, 1, 15),
    )

    assert question.get_global_leaderboard_dates() == (
        datetime_aware(2025, 1, 1),
        datetime_aware(2026, 1, 1),
    )
    assert list(leaderboard.get_questions()) == [question]

    update_leaderboards_for_question(question)


def test_get_global_leaderboard_dates_excludes_open_time_at_gl_end():
    gl_dates = [(datetime_aware(2025, 1, 1), datetime_aware(2026, 1, 1))]
    question = Question(
        type=Question.QuestionType.BINARY,
        open_time=datetime_aware(2026, 1, 1),
        scheduled_close_time=datetime_aware(2026, 1, 2),
        scheduled_resolve_time=None,
        resolution_set_time=None,
    )

    assert question.get_global_leaderboard_dates(gl_dates=gl_dates) is None
