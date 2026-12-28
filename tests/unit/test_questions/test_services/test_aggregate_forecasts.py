from datetime import timedelta

import pytest
from django.utils import timezone

from questions.models import AggregateForecast, GroupOfQuestions, Question
from questions.services.common import get_questions_cutoff
from questions.services.forecasts import (
    get_aggregated_forecasts_for_questions,
    get_last_aggregated_forecasts_for_questions,
)
from questions.types import AggregationMethod
from tests.unit.test_questions.factories import (
    create_question,
    factory_group_of_questions,
)


def aggregate(
    question: Question, method: AggregationMethod, days_ago: float, p: float = 0.6
):
    return AggregateForecast.objects.create(
        question=question,
        method=method,
        start_time=timezone.now() - timedelta(days=days_ago),
        forecast_values=[1 - p, p],
        centers=[1 - p, p],
    )


@pytest.mark.parametrize("staff", [False, True])
def test_last_aggregated_forecasts_per_question_and_method(
    django_assert_num_queries, staff
):
    binary = Question.QuestionType.BINARY
    question = create_question(question_type=binary)
    for days_ago in (5, 4, 3):
        aggregate(question, AggregationMethod.RECENCY_WEIGHTED, days_ago)
    recency = aggregate(question, AggregationMethod.RECENCY_WEIGHTED, 2)
    aggregate(question, AggregationMethod.RECENCY_WEIGHTED, -1)
    aggregate(question, AggregationMethod.UNWEIGHTED, 4)
    unweighted = aggregate(question, AggregationMethod.UNWEIGHTED, 1)
    aggregate(question, AggregationMethod.REPUTATION_WEIGHTED, 3)
    shadow = aggregate(question, AggregationMethod.REPUTATION_WEIGHTED, 2)

    shadow_default = create_question(
        question_type=binary,
        default_aggregation_method=AggregationMethod.REPUTATION_WEIGHTED,
    )
    aggregate(shadow_default, AggregationMethod.REPUTATION_WEIGHTED, 3)
    shadow_default_latest = aggregate(
        shadow_default, AggregationMethod.REPUTATION_WEIGHTED, 1
    )
    shadow_default_unweighted = aggregate(
        shadow_default, AggregationMethod.UNWEIGHTED, 2
    )

    only_future = create_question(question_type=binary)
    aggregate(only_future, AggregationMethod.RECENCY_WEIGHTED, -1)
    empty = create_question(question_type=binary)

    aggregated_forecast_qs = (
        AggregateForecast.objects.all()
        if staff
        else AggregateForecast.objects.exclude_shadow_aggregations()
    )
    with django_assert_num_queries(1):
        forecasts = list(
            get_last_aggregated_forecasts_for_questions(
                [question, shadow_default, only_future, empty], aggregated_forecast_qs
            )
        )

    expected = {recency, unweighted, shadow_default_latest, shadow_default_unweighted}
    if staff:
        expected.add(shadow)
    assert forecasts == sorted(expected, key=lambda f: (f.question_id, f.method))
    assert not any(forecast.get_deferred_fields() for forecast in forecasts)


def test_group_cutoff_reads_cp_only_for_trimmed_cp_ordered_groups(
    django_assert_num_queries,
):
    def group(count: int, **group_kwargs) -> list[Question]:
        group = factory_group_of_questions(**group_kwargs)
        return [
            create_question(question_type=Question.QuestionType.BINARY, group=group)
            for _ in range(count)
        ]

    without_cp = [
        create_question(question_type=Question.QuestionType.BINARY),
        *group(2),
        *group(3, graph_type=GroupOfQuestions.GroupOfQuestionsGraphType.FAN_GRAPH),
        *group(
            3,
            subquestions_order=GroupOfQuestions.GroupOfQuestionsSubquestionsOrder.MANUAL,
        ),
    ]
    with django_assert_num_queries(0):
        assert len(get_questions_cutoff(without_cp, group_cutoff=2)) == 8

    cp_ordered = group(3)
    for question, p in zip(cp_ordered, (0.2, 0.9, 0.5)):
        for days_ago in (2, 1):
            aggregate(question, question.default_aggregation_method, days_ago, p)

    with django_assert_num_queries(1):
        latest = get_aggregated_forecasts_for_questions(cp_ordered, group_cutoff=2)
    assert [len(latest[q]) for q in cp_ordered] == [1, 1, 1]

    with django_assert_num_queries(3):
        history = get_aggregated_forecasts_for_questions(
            cp_ordered, group_cutoff=2, include_cp_history=True
        )
    assert [len(history[q]) for q in cp_ordered] == [1, 2, 2]
