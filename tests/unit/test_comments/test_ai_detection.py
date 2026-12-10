from datetime import timedelta

import pytest
from django.utils import timezone
from django.utils.translation import override

from comments.models import Comment, CommentAIDetection, CommentAIScan
from comments.services import ai_detection
from comments.services.ai_detection import (
    MAX_SCANNED_COMMENTS_PER_USER,
    MAX_SCANNED_WORDS,
    PangramError,
    fetch_pangram_scores,
    run_comment_ai_detection,
    truncate_words,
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
    "stage": "STAGE_SUCCESS",
    "fraction_ai": 0.0,
    "fraction_ai_assisted": 0.1,
    "fraction_human": 0.9,
    "prediction_short": "Human",
}
PANGRAM_AI = {
    "stage": "STAGE_SUCCESS",
    "fraction_ai": 0.7,
    "fraction_ai_assisted": 0.2,
    "fraction_human": 0.1,
    "prediction_short": "Mixed",
}


def words(count: int, word: str = "word") -> str:
    return " ".join([word] * count)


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
    return mocker.patch.object(ai_detection, "send_notification_email_with_template")


def make_comment(post, author=None, text=words(60), **kwargs):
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
        published_at=timezone.now() - timedelta(days=1),
    )


def test_truncate_words_keeps_whitespace():
    assert truncate_words("a  b\n\nc d", 3) == "a  b\n\nc"
    assert truncate_words("a b", 5) == "a b"


def test_scans_first_words_and_logs_scores(post, fetch_scores, send_email):
    comment = make_comment(post, text=words(500))

    detection = run_comment_ai_detection(comment)

    fetch_scores.assert_called_once_with(words(MAX_SCANNED_WORDS))
    assert detection.author == comment.author
    assert detection.fraction_human == 0.9
    assert detection.prediction == "Human"
    assert detection.scanned_words == MAX_SCANNED_WORDS
    assert CommentAIScan.objects.get(comment=comment).detection == detection
    send_email.assert_not_called()


def test_short_comments_wait_to_be_batched(post, fetch_scores):
    author = factory_user()
    first = make_comment(post, author=author, text=words(20, "first"))
    second = make_comment(post, author=author, text=words(20, "second"))
    third = make_comment(post, author=author, text=words(20, "third"))

    assert run_comment_ai_detection(first) is None
    assert run_comment_ai_detection(second) is None
    fetch_scores.assert_not_called()

    detection = run_comment_ai_detection(third)

    fetch_scores.assert_called_once_with(
        f"{words(20, 'first')}\n\n{words(20, 'second')}\n\n{words(20, 'third')}"
    )
    assert set(detection.scans.values_list("comment_id", flat=True)) == {
        first.id,
        second.id,
        third.id,
    }


def test_emails_when_mostly_ai(post, fetch_scores, send_email):
    fetch_scores.return_value = PANGRAM_AI
    comment = make_comment(post)

    run_comment_ai_detection(comment)

    send_email.assert_called_once()
    args, kwargs = send_email.call_args
    assert args[0] == ["mod@metaculus.com"]
    assert "70% AI" in args[1]
    assert f"#comment-{comment.id}" in kwargs["context"]["comments"][0]["url"]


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
    assert not CommentAIScan.objects.exists()


def test_skips_without_api_key(settings, post, fetch_scores):
    settings.PANGRAM_API_KEY = None
    comment = make_comment(post)

    assert run_comment_ai_detection(comment) is None
    fetch_scores.assert_not_called()


def test_api_failure_does_not_fail_comment_task(post, fetch_scores):
    fetch_scores.side_effect = PangramError("Pangram is down")
    comment = make_comment(post)

    run_on_post_comment_create(comment.id)

    assert not CommentAIDetection.objects.exists()


def test_api_failure_leaves_comments_pending(post, fetch_scores):
    fetch_scores.side_effect = PangramError("Pangram is down")
    author = factory_user()
    first = make_comment(post, author=author)

    with pytest.raises(PangramError):
        run_comment_ai_detection(first)

    # Retried along with the author's next comment
    fetch_scores.side_effect = None
    second = make_comment(post, author=author)
    detection = run_comment_ai_detection(second)

    assert detection.scans.count() == 2


@pytest.mark.parametrize(
    "post_changes",
    [
        {"curation_status": Post.CurationStatus.DRAFT},
        {"published_at": None},
        {"published_at": timezone.now() + timedelta(days=1)},
    ],
)
def test_skips_comments_on_unpublished_posts(post, fetch_scores, post_changes):
    for field, value in post_changes.items():
        setattr(post, field, value)
    post.save()
    comment = make_comment(post)

    assert run_comment_ai_detection(comment) is None
    fetch_scores.assert_not_called()


def test_scans_original_text_whatever_the_active_language(post, user1, fetch_scores):
    text = words(2_000, "slovo")

    # Too long to be translated
    with override("cs"):
        comment = create_comment(user=user1, on_post=post, text=text)

    with override("en"):
        run_comment_ai_detection(Comment.objects.get(pk=comment.pk))

    fetch_scores.assert_called_once_with(words(MAX_SCANNED_WORDS, "slovo"))


def test_comment_create_task_runs_scan(post, fetch_scores):
    comment = make_comment(post)

    run_on_post_comment_create(comment.id)

    assert CommentAIScan.objects.get(comment=comment).detection


def test_fetch_pangram_scores_polls_the_task(mocker):
    mocker.patch.object(ai_detection.time, "sleep")
    post_request = mocker.patch.object(ai_detection.requests, "post")
    post_request.return_value.json.return_value = {"task_id": "abc"}
    get_request = mocker.patch.object(ai_detection.requests, "get")
    get_request.return_value.json.side_effect = [
        {"stage": "STAGE_PENDING"},
        PANGRAM_AI,
    ]

    assert fetch_pangram_scores("Some text") == PANGRAM_AI

    assert post_request.call_args.args[0] == f"{ai_detection.PANGRAM_API_URL}/task"
    assert post_request.call_args.kwargs["json"] == {
        "text": "Some text",
        "model": "pangram-4",
    }
    assert post_request.call_args.kwargs["headers"] == {"x-api-key": "test-key"}
    assert get_request.call_args.args[0] == f"{ai_detection.PANGRAM_API_URL}/task/abc"


def test_fetch_pangram_scores_raises_on_failed_task(mocker):
    mocker.patch.object(ai_detection.time, "sleep")
    mocker.patch.object(
        ai_detection.requests, "post"
    ).return_value.json.return_value = {"task_id": "abc"}
    mocker.patch.object(ai_detection.requests, "get").return_value.json.return_value = {
        "stage": "STAGE_FAILED",
        "fraction_ai": 0.0,
    }

    with pytest.raises(PangramError):
        fetch_pangram_scores("Some text")


def test_pending_comments_count_toward_the_cap(post, fetch_scores):
    author = factory_user()
    comments = [
        make_comment(post, author=author, text="word")
        for _ in range(MAX_SCANNED_COMMENTS_PER_USER + 1)
    ]

    for comment in comments:
        run_comment_ai_detection(comment)

    assert (
        CommentAIScan.objects.filter(comment__author=author).count()
        == MAX_SCANNED_COMMENTS_PER_USER
    )
    fetch_scores.assert_not_called()


def test_pending_comments_are_rechecked_before_sending(post, fetch_scores):
    author = factory_user()
    hidden = make_comment(post, author=author, text=words(20, "hidden"))
    run_comment_ai_detection(hidden)
    hidden.is_private = True
    hidden.save()

    first = make_comment(post, author=author, text=words(30, "first"))
    second = make_comment(post, author=author, text=words(30, "second"))
    assert run_comment_ai_detection(first) is None

    detection = run_comment_ai_detection(second)

    fetch_scores.assert_called_once_with(
        f"{words(30, 'first')}\n\n{words(30, 'second')}"
    )
    assert set(detection.scans.values_list("comment_id", flat=True)) == {
        first.id,
        second.id,
    }


def test_comments_past_the_word_limit_stay_pending(post, fetch_scores):
    fetch_scores.side_effect = PangramError("Pangram is down")
    author = factory_user()
    long_comment = make_comment(post, author=author, text=words(500, "long"))

    with pytest.raises(PangramError):
        run_comment_ai_detection(long_comment)

    fetch_scores.side_effect = None
    later = make_comment(post, author=author, text=words(60, "later"))
    detection = run_comment_ai_detection(later)

    fetch_scores.assert_called_with(words(MAX_SCANNED_WORDS, "long"))
    assert list(detection.scans.values_list("comment_id", flat=True)) == [
        long_comment.id
    ]
    assert CommentAIScan.objects.get(comment=later).detection is None


def test_fetch_pangram_scores_gives_up_at_the_deadline(mocker):
    mocker.patch.object(ai_detection.time, "sleep")
    clock = mocker.patch.object(ai_detection.time, "monotonic")
    clock.side_effect = [0, 0, ai_detection.PANGRAM_DEADLINE_SECONDS + 1]
    mocker.patch.object(
        ai_detection.requests, "post"
    ).return_value.json.return_value = {"task_id": "abc"}
    get_request = mocker.patch.object(ai_detection.requests, "get")
    get_request.return_value.json.return_value = {"stage": "STAGE_PENDING"}

    with pytest.raises(PangramError):
        fetch_pangram_scores("Some text")

    assert get_request.call_count == 1
