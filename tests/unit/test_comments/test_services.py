from datetime import timedelta

import pytest  # noqa
from django.utils import timezone
from django.utils.translation import override
from freezegun import freeze_time
from rest_framework.exceptions import ValidationError

from comments.models import (
    Comment,
    CommentVersion,
    KeyFactorVote,
    KeyFactorDriver,
    KeyFactorBaseRate,
)
from rest_framework.exceptions import PermissionDenied

from comments.services.common import (
    create_comment,
    publish_bot_private_comments,
    soft_delete_comment,
    update_comment,
)
from comments.services.key_factors.common import (
    key_factor_vote,
    create_key_factors,
    calculate_freshness_votes_decay,
    calculate_freshness_base_rate,
)
from comments.services.feed import get_comments_feed
from comments.services.notifications import notify_mentioned_users
from posts.models import Post, PostUserSnapshot
from projects.models import Project
from projects.permissions import ObjectPermission
from questions.models import Question
from tests.unit.test_comments.factories import factory_comment, factory_key_factor
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import create_question, factory_forecast
from tests.unit.test_users.factories import factory_user
from tests.unit.utils import datetime_aware


@pytest.fixture()
def post(user1):
    return factory_post(
        author=user1,
        default_project=factory_project(
            # Private Projects
            default_permission=ObjectPermission.FORECASTER,
        ),
        curation_status=Post.CurationStatus.APPROVED,
    )


def test_create_comment__happy_path(post, user1):
    comment = create_comment(user=user1, on_post=post, text="Sample Comment")
    assert comment.text == "Sample Comment"

    # Check counter
    snapshot = PostUserSnapshot.objects.get(user_id=user1.id, post_id=post.id)
    assert snapshot.comments_count == 1

    # Make a reply
    child = create_comment(user=user1, on_post=post, text="Reply", parent=comment)
    assert child.is_private is False
    assert child.parent == child.root == comment

    snapshot = PostUserSnapshot.objects.get(user_id=user1.id, post_id=post.id)
    assert snapshot.comments_count == 2


def test_create_comment__private_happy_path(post, user1):
    comment = create_comment(
        user=user1, on_post=post, text="Private Comment", is_private=True
    )
    assert comment.text == "Private Comment"

    # Check counter, should not be affected
    snapshot = PostUserSnapshot.objects.get(user_id=user1.id, post_id=post.id)
    assert snapshot.comments_count == 0

    # Make a reply
    child = create_comment(user=user1, on_post=post, text="Reply", parent=comment)
    assert child.is_private
    assert child.parent == child.root == comment

    # Still nothing
    snapshot = PostUserSnapshot.objects.get(user_id=user1.id, post_id=post.id)
    assert snapshot.comments_count == 0


@pytest.mark.parametrize(
    "target_username,comment_author_perms,mention,mention_label",
    [
        ["user2", "admin", "user2", "you"],
        ["user_admin", "admin", "admins", "admins"],
        ["user_curator", "admin", "curators", "curators"],
        ["user_curator", "admin", "moderators", "moderators"],
        ["user_forecaster", "admin", "predictors", "predictors"],
        ["user2", "forecaster", "user2", "you"],
        ["user_admin", "forecaster", "admins", "admins"],
        ["user_curator", "forecaster", "curators", "curators"],
        ["user_curator", "forecaster", "moderators", "moderators"],
        ["user_forecaster", "forecaster", "predictors", ""],
    ],
)
def test_notify_mentioned_users(
    mocker,
    user1,
    user2,  # just make sure user2 exists
    question_binary,
    target_username,
    comment_author_perms,
    mention,
    mention_label,
):
    user_admin = factory_user(username="user_admin")
    user_curator = factory_user(username="user_curator")
    user_forecaster = factory_user(username="user_forecaster")

    post = factory_post(
        author=user1,
        title_en="Commented Post",
        default_project=factory_project(
            default_permission=ObjectPermission.FORECASTER,
            override_permissions={
                user_admin.id: ObjectPermission.ADMIN,
                user_curator.id: ObjectPermission.CURATOR,
                user1.id: comment_author_perms,
            },
        ),
        question=question_binary,
    )
    factory_forecast(author=user_forecaster, question=question_binary)

    mock_send_email_with_template = mocker.patch(
        "notifications.services.send_notification_email_with_template"
    )

    notify_mentioned_users(
        create_comment(user=user1, on_post=post, text=f"@{mention} How **are** you?")
    )
    if not mention_label:
        # If there's no mention label, there should be no email!
        # This can happen if a user attempts to mention something they can't actually
        # mention. Like a Forecaster trying to notify all predictors.
        mock_send_email_with_template.assert_not_called()
        return

    mock_send_email_with_template.assert_called()

    assert (
        mock_send_email_with_template.call_args.args[1]
        == f"user1 mentioned {mention_label} on “Commented Post”"
    )

    context = mock_send_email_with_template.call_args.kwargs["context"]
    assert context["recipient"].username == target_username
    assert context["params"]["mention_label"] == mention_label
    assert context["params"]["preview_text"] == f"<b>@{mention}</b> How are you?"
    assert context["params"]["author_id"] == user1.id


def test_key_factor_vote(user1, user2):
    user3 = factory_user()
    user4 = factory_user()
    comment = factory_comment(author=user1, on_post=factory_post(author=user1))
    kf = factory_key_factor(
        comment=comment,
        driver=KeyFactorDriver.objects.create(text="Key Factor Text"),
        votes={user1: 1},
        vote_type=KeyFactorVote.VoteType.STRENGTH,
    )

    def assert_vote(u, vt, expected):
        assert (
            key_factor_vote(kf, u, vote=vt, vote_type=KeyFactorVote.VoteType.STRENGTH)
            == expected
        )

    assert_vote(user3, 5, pytest.approx(2.66, abs=0.01))
    assert_vote(user2, 2, pytest.approx(2.66, abs=0.01))
    # Remove vote
    assert_vote(user2, None, pytest.approx(2.66, abs=0.01))
    # Add neutral vote
    assert_vote(user2, 0, 2)
    # Add 4th vote
    assert_vote(user4, 5, 2.75)


def test_key_factor_vote_reason(user1, user2):
    kf = factory_key_factor(
        comment=factory_comment(author=user1, on_post=factory_post(author=user1)),
        driver=KeyFactorDriver.objects.create(text="Key Factor Text"),
        vote_type=KeyFactorVote.VoteType.STRENGTH,
    )

    key_factor_vote(
        kf,
        user1,
        vote=5,
        vote_type=KeyFactorVote.VoteType.STRENGTH,
        vote_reason=KeyFactorVote.VoteReason.REDUNDANT,
    )

    kfv = KeyFactorVote.objects.filter(key_factor=kf).first()
    assert kfv.vote_reason == KeyFactorVote.VoteReason.REDUNDANT


def test_soft_delete_comment(user1, user2, post):
    factory_comment(author=user2, on_post=post)
    to_be_deleted = factory_comment(author=user2, on_post=post)

    post.update_comment_count()
    assert post.comment_count == 2

    # Read comments
    PostUserSnapshot.update_viewed_at(post, user1)
    snapshot = PostUserSnapshot.objects.get(user=user1, post=post)
    assert snapshot.comments_count == 2

    # Delete already viewed comment
    soft_delete_comment(to_be_deleted)

    snapshot.refresh_from_db()
    assert snapshot.comments_count == 1
    post.refresh_from_db()
    assert post.comment_count == 1

    # Adding new comment
    factory_comment(author=user2, on_post=post)

    # Still not viewed
    snapshot.refresh_from_db()
    assert snapshot.comments_count == 1

    # View action
    PostUserSnapshot.update_viewed_at(post, user1)
    snapshot.refresh_from_db()
    assert snapshot.comments_count == 2
    post.refresh_from_db()
    assert post.comment_count == 2

    # Create a new unread comment and delete it
    to_be_deleted = factory_comment(author=user2, on_post=post)
    post.refresh_from_db()
    assert post.comment_count == 3

    soft_delete_comment(to_be_deleted)
    snapshot.refresh_from_db()
    assert snapshot.comments_count == 2
    assert post.comment_count == 2


def test_create_key_factors__limit_validation(user1, user2, post):
    c1 = factory_comment(author=user1, on_post=post)
    c2 = factory_comment(author=user1, on_post=post)
    create_key_factors(
        c1,
        [
            {"driver": {"text": "1", "impact_direction": -1}},
            {"driver": {"text": "2", "impact_direction": 1}},
            {"driver": {"text": "3", "impact_direction": -1}},
        ],
    )

    assert c1.key_factors.count() == 3

    # Create too many key-factors for one comment
    with pytest.raises(ValidationError):
        create_key_factors(
            c1,
            [
                {"driver": {"text": "4", "impact_direction": 1}},
                {"driver": {"text": "5", "impact_direction": -1}},
            ],
        )

    create_key_factors(
        c2,
        [
            {"driver": {"text": "2.1", "impact_direction": 1}},
            {"driver": {"text": "2.2", "impact_direction": -1}},
            {"driver": {"text": "2.3", "impact_direction": 1}},
        ],
    )
    assert c2.key_factors.count() == 3

    # Create too many key-factors for one post
    with pytest.raises(ValidationError):
        create_key_factors(c2, [{"driver": {"text": "2.4", "impact_direction": -1}}])

    # Check limit does not affect other users
    c3 = factory_comment(author=user2, on_post=post)
    create_key_factors(c3, [{"driver": {"text": "3.1", "impact_direction": 1}}])


@freeze_time("2025-09-30")
def test_calculate_freshness_driver(user1, post):
    # Lifetime: 100 days
    post.open_time = datetime_aware(2025, 6, 22)
    post.save()

    kf = factory_key_factor(
        comment=factory_comment(author=user1, on_post=post),
        driver=KeyFactorDriver.objects.create(text="Driver"),
    )

    # 2**(- (now - vote.created_at) / max(question_lifetime / 5, two_weeks))

    # 1d ago
    # 2 ** (-1 / max(100 / 5, 14)) == 0.967
    with freeze_time("2025-09-29"):
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=KeyFactorVote.VoteStrength.LOW_STRENGTH,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.STRENGTH,
        )

    # 1w ago
    # 2 ** (-7 / max(100 / 5, 14)) == 0.785
    with freeze_time("2025-09-23"):
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=KeyFactorVote.VoteStrength.HIGH_STRENGTH,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.STRENGTH,
        )

    # 2w ago
    # 2 ** (-14 / max(100 / 5, 14)) == 0.616
    with freeze_time("2025-09-16"):
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=KeyFactorVote.VoteStrength.MEDIUM_STRENGTH,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.STRENGTH,
        )

    # ((0.967 * 1 + 0.785 * 5 + 0.616 * 2) + 2 * max(0, 3 - (0.967 + 0.785 + 0.616)))
    # / max((0.967 + 0.785 + 0.616), 3)

    assert calculate_freshness_votes_decay(
        kf, list(kf.votes.all()), 5
    ) == pytest.approx(2.463, abs=0.001)


@freeze_time("2025-09-30")
def test_base_rate_freshness_ignores_time_decay(user1, post):
    post.open_time = datetime_aware(2025, 6, 22)
    post.save()

    comment = factory_comment(author=user1, on_post=post)

    kf = factory_key_factor(
        comment=comment,
        base_rate=KeyFactorBaseRate.objects.create(
            type=KeyFactorBaseRate.BaseRateType.FREQUENCY,
            reference_class="Test",
            rate_numerator=10,
            rate_denominator=20,
            unit="%",
            source="Test Source",
        ),
    )

    with freeze_time("2025-09-29"):  # 1 day ago
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=5,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.DIRECTION,
        )

    with freeze_time("2025-09-23"):  # 1 week ago
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=-5,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.DIRECTION,
        )

    with freeze_time("2025-09-16"):  # 2 weeks ago
        KeyFactorVote.objects.create(
            key_factor=kf,
            score=5,
            user=factory_user(),
            vote_type=KeyFactorVote.VoteType.DIRECTION,
        )

    votes = list(kf.votes.all())
    assert len(votes) == 3

    freshness = calculate_freshness_base_rate(kf, votes)
    assert freshness == pytest.approx(1.666, abs=0.001)


def test_bot_cannot_post_public_comments(post):
    bot = factory_user(is_bot=True, allow_public_comments=False)
    with pytest.raises(PermissionDenied):
        create_comment(user=bot, on_post=post, text="Public comment", is_private=False)


def test_bot_can_post_private_comments(post):
    bot = factory_user(is_bot=True, allow_public_comments=False)
    comment = create_comment(
        user=bot, on_post=post, text="Private comment", is_private=True
    )
    assert comment.is_private is True


def test_bot_with_allow_public_comments_can_post_public(post):
    bot = factory_user(is_bot=True, allow_public_comments=True)
    comment = create_comment(
        user=bot, on_post=post, text="Public comment", is_private=False
    )
    assert comment.is_private is False


FAKE_OPENROUTER_KEY = "sk-or-v1-" + "0123456789abcdef" * 4


@pytest.mark.parametrize("is_bot", [True, False], ids=["bot", "human"])
def test_create_comment__rejects_text_with_credential(post, is_bot):
    author = factory_user(is_bot=is_bot, allow_public_comments=True)
    text = f"*LLMs*: {{'default': {{'api_key': '{FAKE_OPENROUTER_KEY}'}}}}"

    with pytest.raises(ValidationError) as error:
        create_comment(user=author, on_post=post, text=text, is_private=True)

    assert error.value.get_codes() == ["CREDENTIAL_DETECTED"]
    detail = str(error.value.detail)
    assert "OpenRouter" in detail
    assert "forecasting-tools to 0.3.2 or later" in detail
    assert "https://github.com/Metaculus/forecasting-tools/pull/353" in detail
    assert FAKE_OPENROUTER_KEY not in detail
    assert not Comment.objects.filter(author=author).exists()


def test_update_comment__rejects_text_with_credential(post, user1):
    comment = create_comment(user=user1, on_post=post, text="Old text")

    with pytest.raises(ValidationError) as error:
        update_comment(comment, text=f"New text {FAKE_OPENROUTER_KEY}")

    assert error.value.get_codes() == ["CREDENTIAL_DETECTED"]
    assert "forecasting-tools" not in str(error.value.detail)
    comment.refresh_from_db()
    assert comment.text == "Old text"
    assert not CommentVersion.objects.filter(comment=comment).exists()


@pytest.mark.parametrize(
    "is_bot, is_private",
    [(True, False), (False, True)],
    ids=["public_bot_comment", "private_human_comment"],
)
@pytest.mark.parametrize(
    "create_language, edit_language",
    [("en", "original"), ("original", "en")],
)
def test_update_comment__edit_shown_in_every_language(
    post, is_bot, is_private, create_language, edit_language
):
    author = factory_user(is_bot=is_bot, allow_public_comments=True)
    with override(create_language):
        comment = create_comment(
            user=author, on_post=post, text="Old text", is_private=is_private
        )

    with override(edit_language):
        update_comment(comment, text="New text")

    comment.refresh_from_db()
    texts_by_language = {}
    for language in ("original", "en", "es"):
        with override(language):
            texts_by_language[language] = comment.text

    assert texts_by_language == {
        "original": "New text",
        "en": "New text",
        "es": "New text",
    }
    version = CommentVersion.objects.get(comment=comment)
    assert version.text == "Old text"
    assert comment.edit_history == [version.id]


def test_update_comment__keeps_every_version_when_edits_overlap(post, user1):
    comment = create_comment(user=user1, on_post=post, text="v0")
    stale_comment = Comment.objects.get(pk=comment.pk)

    update_comment(comment, text="v1")
    update_comment(stale_comment, text="v2")

    comment.refresh_from_db()
    versions = CommentVersion.objects.filter(comment=comment).order_by("id")
    assert [version.text for version in versions] == ["v0", "v1"]
    assert comment.edit_history == [version.id for version in versions]
    assert comment.text == "v2"


def test_update_comment__keeps_text_stored_only_in_base_column(post, user1):
    comment = create_comment(user=user1, on_post=post, text="Old text")
    Comment.objects.filter(pk=comment.pk).update(text_original=None, text_en=None)

    update_comment(Comment.objects.get(pk=comment.pk), text="New text")

    assert CommentVersion.objects.get(comment=comment).text == "Old text"


def test_comments_feed_search_leaves_search_vector_unloaded(user1, post):
    match = factory_comment(
        author=user1, on_post=post, text_original="Inflation will rise"
    )
    factory_comment(author=user1, on_post=post, text_original="Unrelated")

    found = list(
        get_comments_feed(Comment.objects.all(), search="inflation", sort="relevance")
    )

    assert found == [match]
    assert "text_original_search_vector" in found[0].get_deferred_fields()


def test_publish_bot_private_comments_refreshes_stale_comment_counts():
    project = factory_project(type=Project.ProjectTypes.QUESTION_SERIES)
    question = create_question(
        question_type=Question.QuestionType.BINARY,
        cp_reveal_time=timezone.now() - timedelta(days=1),
    )
    post = factory_post(question=question, default_project=project)
    bot = factory_user(username="bot", is_bot=True)
    factory_comment(author=bot, on_post=post, is_private=True)
    factory_comment(author=bot, on_post=post, is_private=False)
    Post.objects.filter(pk=post.pk).update(comment_count=0)

    assert publish_bot_private_comments(project) == 1
    post.refresh_from_db()
    assert post.comment_count == 2

    Post.objects.filter(pk=post.pk).update(comment_count=0)

    assert publish_bot_private_comments(project) == 0
    post.refresh_from_db()
    assert post.comment_count == 2
