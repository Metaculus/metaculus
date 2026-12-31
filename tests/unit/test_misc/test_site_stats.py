import pytest

from misc.services.stats import get_cached_site_stats
from posts.models import Post
from projects.permissions import ObjectPermission
from questions.models import Question
from questions.types import AggregationMethod
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.factories import create_question, factory_forecast
from tests.unit.test_users.factories import factory_user
from users.services.profile_stats import get_forecasting_stats_data


def create_post(default_permission) -> Post:
    return factory_post(
        author=factory_user(),
        default_project=factory_project(default_permission=default_permission),
        question=create_question(question_type=Question.QuestionType.BINARY),
    )


@pytest.fixture
def posts():
    return [
        create_post(ObjectPermission.FORECASTER),
        create_post(ObjectPermission.VIEWER),
        create_post(None),
    ]


def set_forecasts_counts(posts, counts):
    for post, count in zip(posts, counts, strict=True):
        Post.objects.filter(pk=post.pk).update(forecasts_count=count)


def test_site_stats_only_include_public_posts(posts):
    set_forecasts_counts(posts, [5, 2, 100])
    stats = get_cached_site_stats.__wrapped__()
    assert stats["predictions"] == 7
    assert stats["questions"] == 2


def test_site_stats_without_posts():
    assert get_cached_site_stats.__wrapped__()["predictions"] == 0


def test_global_forecasting_stats(posts):
    forecasted, only_spam, private = (post.question for post in posts)
    for author in (factory_user(), factory_user()):
        factory_forecast(author=author, question=forecasted, post=forecasted.post)
    factory_forecast(
        author=factory_user(is_spam=True), question=only_spam, post=only_spam.post
    )
    factory_forecast(author=factory_user(), question=private, post=private.post)
    # Creating a forecast saves its post, so set these last
    set_forecasts_counts(posts, [5, 2, 100])

    stats = get_forecasting_stats_data(
        scores=[], aggregation_method=AggregationMethod.RECENCY_WEIGHTED
    )
    assert stats["forecasts_count"] == 7
    assert stats["questions_predicted_count"] == 1
