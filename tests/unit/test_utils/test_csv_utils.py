import hashlib
import io
import zipfile

from django.db import connection
from django.test.utils import CaptureQueriesContext

from questions.models import Forecast, Question
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import factory_forecast
from utils.csv_utils import anonymize_user_id, generate_data


def test_generate_data_loads_only_exported_rows(question_binary, user1, user2):
    factory_post(author=user2, question=question_binary)
    factory_forecast(author=user1, question=question_binary, probability_yes=0.6)
    factory_forecast(author=user1, question=question_binary, probability_yes=0.7)

    with CaptureQueriesContext(connection) as ctx:
        data = generate_data(
            questions=Question.objects.filter(pk__in=[question_binary.pk]),
            user_forecasts=Forecast.objects.filter(question=question_binary),
        )

    sqls = [q["sql"] for q in ctx.captured_queries]
    assert all(" WHERE " in sql for sql in sqls if 'FROM "users_user"' in sql)
    assert not [sql for sql in sqls if 'WHERE "questions_question"."id" = ' in sql]
    with zipfile.ZipFile(io.BytesIO(data)) as zip_file:
        assert "user1" in zip_file.read("forecast_data.csv").decode()


def test_anonymized_export_does_not_use_reversible_user_hash(
    question_binary, user1, user2
):
    factory_post(author=user2, question=question_binary)
    factory_forecast(author=user1, question=question_binary, probability_yes=0.6)

    data = generate_data(
        questions=Question.objects.filter(pk__in=[question_binary.pk]),
        user_forecasts=Forecast.objects.filter(question=question_binary),
        anonymized=True,
    )

    with zipfile.ZipFile(io.BytesIO(data)) as zip_file:
        forecast_data = zip_file.read("forecast_data.csv").decode()

    assert "user1" not in forecast_data
    assert anonymize_user_id(user1.id) in forecast_data
    # Anyone can compute this one for every user id
    assert hashlib.sha256(str(user1.id).encode()).hexdigest() not in forecast_data


def test_anonymize_user_id_is_stable_and_keyed(settings):
    reference = anonymize_user_id(42)

    assert reference == anonymize_user_id(42)
    assert reference != anonymize_user_id(43)

    settings.SECRET_KEY = "another-secret"
    assert reference != anonymize_user_id(42)
