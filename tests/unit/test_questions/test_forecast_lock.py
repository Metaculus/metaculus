import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch

import pytest
from django.db import connection, transaction
from django.utils import timezone
from django.utils.module_loading import import_string
from rest_framework.reverse import reverse
from rest_framework.test import APIClient

from questions.models import Forecast, Question, UserForecastNotification
from questions.services.forecasts import create_forecast
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import (
    create_question,
    factory_group_of_questions,
)
from tests.unit.test_users.factories import factory_user

BULK_URL = reverse("bulk-forecast-comment")
SINGLE_URL = reverse("create-forecast")
WITHDRAW_URL = reverse("create-withdraw")


def run_overlapping(first: Callable, second: Callable):
    """
    Runs `second` in another connection while the transaction of `first` is still
    open, then commits `first`. Returns the result of `second`.
    """

    results = []

    def target():
        try:
            results.append(second())
        finally:
            connection.close()

    thread = threading.Thread(target=target, daemon=True)

    with transaction.atomic():
        first()
        thread.start()
        thread.join(timeout=1)

    thread.join(timeout=15)
    assert not thread.is_alive()

    return results[0]


def run_paused(target: str, first: Callable, second: Callable) -> list:
    """
    Pauses `first` where it calls `target`, and runs `second` in the meantime.
    `first` continues once `second` is done, or after a second if `second` is
    waiting for it. Returns the results of both.
    """

    function = import_string(target)
    paused, done = threading.Event(), threading.Event()

    def pause(*args, **kwargs):
        if not paused.is_set():
            paused.set()
            done.wait(timeout=1)
        return function(*args, **kwargs)

    def run(request: Callable):
        try:
            return request()
        finally:
            connection.close()

    with patch(target, pause), ThreadPoolExecutor() as pool:
        futures = [pool.submit(run, first)]
        assert paused.wait(timeout=15)
        futures.append(pool.submit(run, second))
        futures[1].add_done_callback(lambda _: done.set())

        return [future.result(timeout=15) for future in futures]


def create_open_question(**kwargs) -> Question:
    return create_question(
        question_type=Question.QuestionType.BINARY,
        open_time=datetime(2000, 1, 1, tzinfo=dt_timezone.utc),
        scheduled_close_time=datetime(3000, 1, 1, tzinfo=dt_timezone.utc),
        **kwargs,
    )


@pytest.fixture()
def question():
    question = create_open_question()
    factory_post(question=question)
    return question


@pytest.fixture()
def client(user1):
    # Not token auth: it updates the API key's row, which `run_overlapping` would
    # keep locked
    client = APIClient()
    client.force_authenticate(user1)
    return client


@pytest.fixture()
def bulk_forecast(client, question):
    def f():
        response = client.post(
            BULK_URL,
            {"forecasts": [{"question": question.id, "probability_yes": 0.6}]},
            format="json",
        )
        assert response.status_code == 201

    return f


@pytest.mark.django_db(transaction=True)
class TestForecastLock:
    @pytest.mark.parametrize("url", [BULK_URL, SINGLE_URL])
    def test_second_forecast_replaces_the_first(
        self, client, question, bulk_forecast, url
    ):
        forecasts = [{"question": question.id, "probability_yes": 0.9}]

        response = run_overlapping(
            bulk_forecast,
            lambda: client.post(
                url,
                {"forecasts": forecasts} if url == BULK_URL else forecasts,
                format="json",
            ),
        )

        assert response.status_code == 201
        first, second = question.user_forecasts.order_by("start_time")
        assert (first.probability_yes, second.probability_yes) == (0.6, 0.9)
        assert first.end_time == second.start_time
        assert second.end_time is None

    @pytest.mark.parametrize("delay", [None, timedelta(hours=1)])
    def test_withdrawal_ends_the_newest_forecast(
        self, user1, client, question, bulk_forecast, delay
    ):
        create_forecast(question=question, user=user1, probability_yes=0.3)
        withdrawal = {"question": question.id}
        if delay:
            withdrawal["withdraw_at"] = timezone.now() + delay

        response = run_overlapping(
            bulk_forecast,
            lambda: client.post(WITHDRAW_URL, [withdrawal], format="json"),
        )

        assert response.status_code == 201
        first, second = question.user_forecasts.order_by("start_time")
        assert first.end_time == second.start_time
        assert second.end_time is not None
        if delay:
            assert second.end_time == withdrawal["withdraw_at"]

    def test_comments_on_the_same_posts(self, client):
        post_1, post_2 = factory_post(), factory_post()

        def comment_on(*posts):
            comments = [
                {"on_post": post.id, "text": "test", "is_private": True}
                for post in posts
            ]
            return client.post(BULK_URL, {"comments": comments}, format="json")

        # Called for each comment, right after the post's snapshot is updated
        responses = run_paused(
            "comments.services.common.trigger_update_comment_translations",
            lambda: comment_on(post_1, post_2),
            lambda: comment_on(post_2, post_1),
        )

        assert [r.status_code for r in responses] == [201, 201]

    def test_first_forecasts_on_a_group_post(self, user1, client):
        post = factory_post(group_of_questions=factory_group_of_questions())
        question_1, question_2 = [
            create_open_question(group=post.group_of_questions) for _ in range(2)
        ]

        def forecast(question):
            data = [{"question": question.id, "probability_yes": 0.6}]
            return client.post(SINGLE_URL, data, format="json")

        responses = run_paused(
            "questions.services.forecasts.create_subscription_cp_change",
            lambda: forecast(question_1),
            lambda: forecast(question_2),
        )

        assert [r.status_code for r in responses] == [201, 201]
        assert post.subscriptions.filter(user=user1, is_global=True).count() == 1

    def test_reminder_is_for_the_newest_forecast(self, user1, client, question):
        def forecast():
            data = {
                "question": question.id,
                "probability_yes": 0.6,
                "end_time": timezone.now() + timedelta(days=60),
            }
            return client.post(SINGLE_URL, [data], format="json")

        responses = run_paused(
            "questions.services.forecasts.update_forecast_notification",
            forecast,
            forecast,
        )

        assert [r.status_code for r in responses] == [201, 201]
        notification = UserForecastNotification.objects.get(
            user=user1, question=question
        )
        newest = question.user_forecasts.latest("start_time")
        assert notification.forecast_id == newest.id


def test_forecast_of_spam_user_replaces_the_previous_one(question):
    user = factory_user(is_spam=True)

    for probability in (0.3, 0.6):
        create_forecast(question=question, user=user, probability_yes=probability)

    first, second = Forecast.all_objects.filter(author=user).order_by("start_time")
    assert first.end_time == second.start_time
    assert second.end_time is None
