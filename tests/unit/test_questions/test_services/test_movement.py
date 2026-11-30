from datetime import timedelta

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from freezegun import freeze_time

from questions.models import Question
from questions.services.movement import compute_question_movement
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import create_question, factory_forecast
from tests.unit.utils import datetime_aware
from utils.the_math.aggregations import get_aggregations_at_time
from utils.the_math.measures import prediction_difference_for_sorting


@freeze_time("2025-05-01")
def test_compute_question_movement_loads_forecasts_once(user1, user2):
    question = create_question(
        question_type=Question.QuestionType.BINARY,
        open_time=datetime_aware(2025, 1, 1),
        scheduled_close_time=datetime_aware(2025, 6, 1),
    )
    factory_post(author=user1, question=question)
    now = timezone.now()
    day, week_ago = timedelta(days=1), now - timedelta(days=7)
    # active a week ago only, now only, and both times
    for author, probability, start, end in [
        (user1, 0.2, week_ago - day, now - day),
        (user1, 0.9, now - day, None),
        (user2, 0.4, week_ago - 2 * day, None),
    ]:
        factory_forecast(
            author=author,
            question=question,
            probability_yes=probability,
            start_time=start,
            end_time=end,
        )
    method = question.default_aggregation_method
    cp_now, cp_week_ago = (
        get_aggregations_at_time(question, time, [method], include_bots=None)[method]
        for time in (now, week_ago)
    )

    with CaptureQueriesContext(connection) as queries:
        movement = compute_question_movement(question)

    assert cp_now.forecast_values != cp_week_ago.forecast_values
    assert movement == prediction_difference_for_sorting(
        cp_now.get_prediction_values(),
        cp_week_ago.get_prediction_values(),
        question.type,
    )
    assert len([q for q in queries if 'FROM "questions_forecast"' in q["sql"]]) == 1
