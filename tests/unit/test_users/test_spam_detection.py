from unittest.mock import AsyncMock

import pytest

from users.models import UserSpamActivity
from users.services.spam_detection import (
    check_and_handle_content_spam,
    check_profile_data_for_spam,
)
from tests.unit.test_users.factories import factory_user


@pytest.mark.parametrize("is_bot", [True, False])
def test_profile_spam_prompt_has_futureeval_rule_only_for_bots(
    mocker, settings, is_bot: bool
) -> None:
    settings.OPENROUTER_API_KEY = "test-key"
    generate_text = mocker.patch(
        "users.services.spam_detection.generate_text_async",
        new=AsyncMock(return_value="Factual bot description.\nFALSE"),
    )
    user = factory_user(is_bot=is_bot)

    check_profile_data_for_spam(
        user, bio="A forecasting bot that aggregates several LLM estimates."
    )

    system_prompt = generate_text.call_args.kwargs["system_prompt"]
    assert ("FutureEval" in system_prompt) is is_bot


def test_check_and_handle_content_spam_defaults_to_not_spam_when_openai_fails(
    mocker, settings
):
    settings.CHECK_FOR_SPAM_IN_COMMENTS_AND_POSTS = True
    user = factory_user(check_for_spam=True)
    mocker.patch(
        "users.services.spam_detection.should_check_for_user_spam"
    ).return_value = True
    mocker.patch(
        "users.services.spam_detection.run_spam_analysis",
        side_effect=RuntimeError("OpenAI quota exhausted"),
    )

    is_spam = check_and_handle_content_spam(
        author=user,
        content_text="Sample comment",
        content_id=123,
        content_type=UserSpamActivity.SpamContentType.COMMENT,
        content_admin_url="/admin/comments/comment/123/change/",
        content_frontend_url="/questions/1/#comment-123",
        admin_emails=[],
    )

    assert is_spam is False
    assert UserSpamActivity.objects.count() == 0
