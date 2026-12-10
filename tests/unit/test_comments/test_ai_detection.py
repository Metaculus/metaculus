import pytest
from django.utils.translation import override

from comments.models import Comment, CommentAIDetection
from comments.services import ai_detection
from comments.services.ai_detection import (
    MAX_SCANNED_CHARS,
    MAX_SCANNED_COMMENTS_PER_USER,
    run_comment_ai_detection,
)
from comments.services.common import create_comment
from comments.tasks import run_on_post_comment_create
from posts.models import Post
from projects.permissions import ObjectPermission
from tests.unit.test_comments.factories import factory_comment
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_users.factories import factory_user

PANGRAM_HUMAN = {
    "fraction_ai": 0.0,
    "fraction_ai_assisted": 0.1,
    "fraction_human": 0.9,
    "prediction_short": "Human",
}
PANGRAM_AI = {
    "fraction_ai": 0.7,
    "fraction_ai_assisted": 0.2,
    "fraction_human": 0.1,
    "prediction_short": "Mixed",
}


@pytest.fixture(autouse=True)
def pangram_settings(settings):
    settings.PANGRAM_API_KEY = "test-key"
    settings.AI_COMMENT_DETECTION_ALERT_EMAILS = ["mod@metaculus.com"]


@pytest.fixture
def fetch_scores(mocker):
    return mocker.patch.object(
        ai_detection, "fetch_pangram_scores", return_value=PANGRAM_HUMAN
    )


@pytest.fixture
def send_email(mocker):
    return mocker.patch("utils.email.send_email_async.send")


def make_comment(post, author=None, text="Hi", **kwargs):
    return factory_comment(
        author=author or factory_user(), on_post=post, text_original=text, **kwargs
    )


@pytest.fixture
def post(user1):
    return factory_post(
        author=user1,
        default_project=factory_project(
            default_permission=ObjectPermission.FORECASTER,
        ),
        curation_status=Post.CurationStatus.APPROVED,
    )


def test_scans_first_chars_and_logs_scores(post, fetch_scores, send_email):
    comment = make_comment(post, text="a" * 5000)

    detection = run_comment_ai_detection(comment)

    fetch_scores.assert_called_once_with("a" * MAX_SCANNED_CHARS)
    assert detection == CommentAIDetection.objects.get(comment=comment)
    assert detection.fraction_human == 0.9
    assert detection.prediction == "Human"
    assert detection.scanned_chars == MAX_SCANNED_CHARS
    send_email.assert_not_called()


def test_emails_when_mostly_ai(post, fetch_scores, send_email):
    fetch_scores.return_value = PANGRAM_AI
    comment = make_comment(post)

    run_comment_ai_detection(comment)

    send_email.assert_called_once()
    kwargs = send_email.call_args.kwargs
    assert kwargs["recipient_list"] == ["mod@metaculus.com"]
    assert "70% AI" in kwargs["subject"]
    assert "<b>AI:</b> 70%" in kwargs["html_message"]


def test_only_first_comments_per_user_are_scanned(post, fetch_scores, send_email):
    author = factory_user()
    comments = [
        make_comment(post, author=author)
        for _ in range(MAX_SCANNED_COMMENTS_PER_USER + 1)
    ]

    results = [run_comment_ai_detection(c) for c in comments]

    assert all(results[:-1])
    assert results[-1] is None
    assert fetch_scores.call_count == MAX_SCANNED_COMMENTS_PER_USER


@pytest.mark.parametrize(
    "comment_kwargs, author_kwargs",
    [
        ({"is_private": True}, {}),
        ({"is_soft_deleted": True}, {}),
        ({}, {"is_bot": True}),
    ],
)
def test_skips_ineligible_comments(post, fetch_scores, comment_kwargs, author_kwargs):
    comment = make_comment(post, author=factory_user(**author_kwargs), **comment_kwargs)

    assert run_comment_ai_detection(comment) is None
    fetch_scores.assert_not_called()


def test_skips_without_api_key(settings, post, fetch_scores):
    settings.PANGRAM_API_KEY = None
    comment = make_comment(post)

    assert run_comment_ai_detection(comment) is None
    fetch_scores.assert_not_called()


def test_api_failure_does_not_fail_comment_task(post, fetch_scores):
    fetch_scores.side_effect = RuntimeError("Pangram is down")
    comment = make_comment(post)

    run_on_post_comment_create(comment.id)

    assert not CommentAIDetection.objects.exists()


def test_skips_comments_on_unapproved_posts(post, fetch_scores):
    post.curation_status = Post.CurationStatus.DRAFT
    post.save()
    comment = make_comment(post)

    assert run_comment_ai_detection(comment) is None
    fetch_scores.assert_not_called()


def test_scans_original_text_whatever_the_active_language(post, user1, fetch_scores):
    text = "x" * 10_001

    # Too long to be translated
    with override("cs"):
        comment = create_comment(user=user1, on_post=post, text=text)

    with override("en"):
        run_comment_ai_detection(Comment.objects.get(pk=comment.pk))

    fetch_scores.assert_called_once_with(text[:MAX_SCANNED_CHARS])


def test_comment_create_task_runs_scan(post, fetch_scores):
    comment = make_comment(post)

    run_on_post_comment_create(comment.id)

    assert CommentAIDetection.objects.filter(comment=comment).exists()
