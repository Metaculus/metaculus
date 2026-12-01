from datetime import timedelta
from unittest.mock import patch

import pytest
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone

from questions.models import AggregateForecast, Question
from questions.services.aggregate_cache import bump_version
from questions.services.forecasts import get_aggregated_forecasts_for_questions
from questions.types import AggregationMethod
from tests.unit.test_questions.factories import create_question

RECENCY = AggregationMethod.RECENCY_WEIGHTED


@pytest.fixture(autouse=True)
def aggregates_cache():
    with override_settings(AGGREGATE_CACHE_ENABLED=True):
        cache.delete_pattern("aggregates*")
        yield
        cache.delete_pattern("aggregates*")


def aggregate(question: Question, method: str, days_ago: float):
    p = 0.3 + days_ago / 100
    return AggregateForecast.objects.create(
        question=question,
        method=method,
        start_time=timezone.now() - timedelta(days=days_ago),
        forecast_values=[1 - p, p],
        centers=[1 - p, p],
        means=[p],
    )


@pytest.fixture
def questions():
    question = create_question(question_type=Question.QuestionType.BINARY)
    for days_ago in (9, 5, 3, -1):
        aggregate(question, RECENCY, days_ago)
    for days_ago in (8, 4):
        aggregate(question, AggregationMethod.UNWEIGHTED, days_ago)
    aggregate(question, AggregationMethod.REPUTATION_WEIGHTED, 2)
    shadow_default = create_question(
        question_type=Question.QuestionType.BINARY,
        default_aggregation_method=AggregationMethod.REPUTATION_WEIGHTED,
    )
    for days_ago in (6, 1):
        aggregate(shadow_default, AggregationMethod.REPUTATION_WEIGHTED, days_ago)
    empty = create_question(question_type=Question.QuestionType.BINARY)
    return [question, shadow_default, empty]


def fetch(questions, **kwargs):
    return {
        question.pk: [
            (
                f.pk,
                f.method,
                f.start_time,
                f.centers,
                sorted(f.get_deferred_fields()),
                f.__dict__.get("forecast_values"),
            )
            for f in forecasts
        ]
        for question, forecasts in get_aggregated_forecasts_for_questions(
            questions, **kwargs
        ).items()
    }


@pytest.mark.parametrize("include_cp_history", [False, True])
def test_cached_rows_match_db(questions, django_assert_num_queries, include_cp_history):
    from_db = fetch(questions, include_cp_history=include_cp_history)
    with django_assert_num_queries(0):
        assert fetch(questions, include_cp_history=include_cp_history) == from_db
    assert len(from_db[questions[0].pk]) == (5 if include_cp_history else 2)


def test_version_bump_reads_fresh_rows(questions):
    fetch(questions, include_cp_history=True)
    AggregateForecast.objects.filter(question=questions[0]).update(centers=[0.1, 0.9])
    stale = fetch(questions, include_cp_history=True)
    assert {f[3][1] for f in stale[questions[0].pk]} != {0.9}

    bump_version(questions[0].pk)
    fresh = fetch(questions, include_cp_history=True)
    assert {f[3][1] for f in fresh[questions[0].pk]} == {0.9}


def test_started_future_row_reads_db(questions):
    fetch(questions, include_cp_history=True)
    later = timezone.now() + timedelta(days=2)
    with patch("django.utils.timezone.now", return_value=later):
        cached = fetch(questions, include_cp_history=True)
        cache.delete_pattern("aggregates*")
        assert cached == fetch(questions, include_cp_history=True)
    assert len(cached[questions[0].pk]) == 6


def test_custom_queryset_skips_cache(questions, django_assert_num_queries):
    fetch(questions)
    with django_assert_num_queries(1):
        fetch(questions, aggregated_forecast_qs=AggregateForecast.objects.all())
