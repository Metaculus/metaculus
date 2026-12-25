from unittest.mock import AsyncMock

import pytest

from users.models import UserSpamActivity
from users.services.spam_detection import (
    ProfileSpamAnalysis,
    check_and_handle_content_spam,
    check_profile_data_for_spam,
)
from tests.unit.test_users.factories import factory_user


def mock_profile_spam_analysis(mocker, spam_confidence: float = 0.1) -> AsyncMock:
    settings_patch = mocker.patch("users.services.spam_detection.settings")
    settings_patch.OPENROUTER_API_KEY = "test-key"
    return mocker.patch(
        "users.services.spam_detection.run_profile_spam_analysis",
        new=AsyncMock(
            return_value=ProfileSpamAnalysis(
                reason="Factual bot description.", spam_confidence=spam_confidence
            )
        ),
    )


@pytest.mark.parametrize("is_bot", [True, False])
def test_profile_spam_prompt_has_futureeval_rule_only_for_bots(
    mocker, is_bot: bool
) -> None:
    run_analysis = mock_profile_spam_analysis(mocker)
    user = factory_user(is_bot=is_bot)

    check_profile_data_for_spam(
        user, bio="A forecasting bot that aggregates several LLM estimates."
    )

    system_prompt = run_analysis.call_args.args[0]
    assert ("profile is registered as an AI forecasting bot" in system_prompt) is is_bot
    assert ("Describing their own forecasting bot is not spam" in system_prompt) is (
        not is_bot
    )


def test_profile_spam_prompt_names_a_humans_bots(mocker) -> None:
    run_analysis = mock_profile_spam_analysis(mocker)
    owner = factory_user(username="owner")
    factory_user(username="owner-bot", is_bot=True, bot_owner=owner)

    check_profile_data_for_spam(owner, bio="I run @owner-bot in FutureEval.")

    assert "@owner-bot" in run_analysis.call_args.args[0]


def test_profile_spam_returns_the_models_confidence(mocker) -> None:
    mock_profile_spam_analysis(mocker, spam_confidence=0.9)
    user = factory_user()

    spam_confidence, reason = check_profile_data_for_spam(
        user, bio="Buy cheap watches", website="https://watches.example"
    )

    assert spam_confidence == 0.9
    assert reason == "Factual bot description."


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
