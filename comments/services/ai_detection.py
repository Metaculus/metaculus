import re
import time

import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from comments.models import Comment, CommentAIDetection, CommentAIScan
from posts.models import Post
from users.models import User
from utils.email import send_notification_email_with_template
from utils.frontend import build_post_comment_url


PANGRAM_API_URL = "https://text.external-api.pangram.com"
PANGRAM_MODEL = "pangram-4"
PANGRAM_POLL_INTERVAL_SECONDS = 2
PANGRAM_MAX_POLLS = 60

MAX_SCANNED_COMMENTS_PER_USER = 10
# Pangram can't judge texts under 50 words, so shorter comments wait to be sent
# along with the author's next ones
MIN_SCANNED_WORDS = 50
# Pangram bills per started 100 words, and may count words a bit differently
MAX_SCANNED_WORDS = 190
ALERT_FRACTION_AI_THRESHOLD = 0.5

WORD_RE = re.compile(r"\S+")


class PangramError(Exception):
    pass


def is_comment_eligible_for_ai_detection(comment: Comment) -> bool:
    if not settings.PANGRAM_API_KEY:
        return False

    if comment.is_soft_deleted or comment.is_private:
        return False

    post = comment.on_post

    # Only comments anyone can read: a post's comments are hidden until it's
    # approved and published
    if (
        not post
        or post.is_private()
        or post.curation_status != Post.CurationStatus.APPROVED
        or not post.published_at
        or post.published_at > timezone.now()
    ):
        return False

    # Bots are AI by design, scanning them would only spend credits
    return not comment.author.is_bot


def count_words(text: str) -> int:
    return len(WORD_RE.findall(text))


def truncate_words(text: str, max_words: int) -> str:
    """
    First `max_words` words of a text, keeping its original whitespace
    """

    for index, match in enumerate(WORD_RE.finditer(text)):
        if index == max_words - 1:
            return text[: match.end()]

    return text


def fetch_pangram_scores(text: str) -> dict:
    headers = {"x-api-key": settings.PANGRAM_API_KEY}

    response = requests.post(
        f"{PANGRAM_API_URL}/task",
        headers=headers,
        json={"text": text, "model": PANGRAM_MODEL},
        timeout=30,
    )
    response.raise_for_status()
    task_id = response.json()["task_id"]

    for _ in range(PANGRAM_MAX_POLLS):
        time.sleep(PANGRAM_POLL_INTERVAL_SECONDS)

        response = requests.get(
            f"{PANGRAM_API_URL}/task/{task_id}", headers=headers, timeout=30
        )
        response.raise_for_status()
        result = response.json()

        # A failed task still answers 200, with zeroed scores
        if result.get("stage") == "STAGE_SUCCESS":
            return result
        if result.get("stage") == "STAGE_FAILED":
            raise PangramError(f"Pangram task {task_id} failed")

    raise PangramError(f"Pangram task {task_id} did not finish in time")


def add_comment_to_scans(comment: Comment) -> bool:
    scanned_count = CommentAIScan.objects.filter(
        comment__author=comment.author, detection__isnull=False
    ).count()

    if scanned_count >= MAX_SCANNED_COMMENTS_PER_USER:
        return False

    _, created = CommentAIScan.objects.get_or_create(comment=comment)

    return created


def run_comment_ai_detection(comment: Comment) -> CommentAIDetection | None:
    if not is_comment_eligible_for_ai_detection(comment):
        return None

    if not add_comment_to_scans(comment):
        return None

    author = comment.author
    pending_scans = list(
        CommentAIScan.objects.filter(
            comment__author=author,
            comment__is_soft_deleted=False,
            detection__isnull=True,
        )
        .select_related("comment__on_post")
        .order_by("comment__created_at", "comment_id")
    )
    batch_text = "\n\n".join(
        text
        for scan in pending_scans
        if (text := (scan.comment.text_original or "").strip())
    )

    # Not enough words yet, the comments wait for the author's next ones
    if count_words(batch_text) < MIN_SCANNED_WORDS:
        return None

    scanned_text = truncate_words(batch_text, MAX_SCANNED_WORDS)
    # On failure, the comments stay pending and are retried with the next one
    scores = fetch_pangram_scores(scanned_text)

    with transaction.atomic():
        detection = CommentAIDetection.objects.create(
            author=author,
            fraction_ai=scores["fraction_ai"],
            fraction_ai_assisted=scores["fraction_ai_assisted"],
            fraction_human=scores["fraction_human"],
            prediction=scores.get("prediction_short") or "",
            scanned_words=count_words(scanned_text),
        )
        CommentAIScan.objects.filter(pk__in=[scan.pk for scan in pending_scans]).update(
            detection=detection
        )

    if detection.fraction_ai >= ALERT_FRACTION_AI_THRESHOLD:
        send_ai_comment_alert_email(
            author, [scan.comment for scan in pending_scans], detection, scanned_text
        )

    return detection


def send_ai_comment_alert_email(
    author: User,
    comments: list[Comment],
    detection: CommentAIDetection,
    scanned_text: str,
) -> None:
    recipients = settings.AI_COMMENT_DETECTION_ALERT_EMAILS

    if not recipients:
        return

    send_notification_email_with_template(
        recipients,
        f"Possible AI-generated comment from {author.username} "
        f"({detection.fraction_ai:.0%} AI)",
        "emails/ai_comment_to_admins.html",
        context={
            "author": author,
            "detection": detection,
            "scanned_text": scanned_text,
            "comments": [
                {
                    "id": comment.id,
                    "url": build_post_comment_url(comment.on_post, comment.id),
                }
                for comment in comments
            ],
        },
    )
