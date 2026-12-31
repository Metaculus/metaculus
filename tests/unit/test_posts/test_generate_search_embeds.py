from datetime import timedelta

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone

from questions.models import Question
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import create_question

COMMAND = "posts.management.commands.generate_search_embeds"


@pytest.fixture()
def mock_embed(mocker):
    return mocker.patch(f"{COMMAND}.update_post_search_embedding_vector")


@pytest.fixture()
def mock_rebuild(mocker):
    return mocker.patch(f"{COMMAND}.rebuild_related_articles_for_post")


def _post(**kwargs):
    kwargs.setdefault("scheduled_close_time", timezone.now() + timedelta(days=1))

    return factory_post(
        question=create_question(question_type=Question.QuestionType.BINARY),
        embedding_vector=kwargs.pop("embedding_vector", [1, 0, 0]),
        **kwargs,
    )


def _processed(mock):
    return {call.args[0].pk for call in mock.call_args_list}


def test_all_open_skips_closed_posts(mock_embed, mock_rebuild):
    now = timezone.now()
    open_post = _post()
    _post(resolved=True)
    _post(actual_close_time=now - timedelta(days=1))
    # Past its scheduled close, but not marked as closed yet
    _post(scheduled_close_time=now - timedelta(hours=1))

    call_command("generate_search_embeds", "--all", "--open")

    assert _processed(mock_embed) == {open_post.pk}
    assert _processed(mock_rebuild) == {open_post.pk}


def test_default_only_fills_missing_vectors(mock_embed, mock_rebuild):
    _post()
    missing = _post(embedding_vector=None)

    call_command("generate_search_embeds")

    assert _processed(mock_embed) == {missing.pk}
    mock_rebuild.assert_not_called()


def test_failures_are_reported_after_processing_the_rest(mock_embed, mock_rebuild):
    failing, other = _post(), _post()

    def embed(post):
        if post.pk == failing.pk:
            raise RuntimeError("boom")

    mock_embed.side_effect = embed

    with pytest.raises(CommandError, match=str(failing.pk)):
        call_command("generate_search_embeds", "--all")

    assert _processed(mock_rebuild) == {other.pk}
