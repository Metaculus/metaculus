import logging
import textwrap

import requests
from django.conf import settings
from django.db.models.functions import Substr

from comments.models import Comment, CommentAIDetection
from comments.services.text_archive import ORIGINAL_TEXT
from posts.models import Post
from misc.tasks import send_email_async
from utils.frontend import build_frontend_url, build_post_comment_url

logger = logging.getLogger(__name__)

PANGRAM_API_URL = "https://text.api.pangram.com/v3"
MAX_SCANNED_COMMENTS_PER_USER = 10
MAX_SCANNED_CHARS = 1000
ALERT_FRACTION_AI_THRESHOLD = 0.5


def is_comment_eligible_for_ai_detection(comment: Comment) -> bool:
    if not settings.PANGRAM_API_KEY:
        return False

    if comment.is_soft_deleted or comment.is_private:
        return False

    post = comment.on_post

    if (
        not post
        or post.is_private()
        or post.curation_status != Post.CurationStatus.APPROVED
    ):
        return False

    # Bots are AI by design, scanning them would only spend credits
    if comment.author.is_bot:
        return False

    return (
        CommentAIDetection.objects.filter(comment__author=comment.author).count()
        < MAX_SCANNED_COMMENTS_PER_USER
    )


def get_scanned_text(comment: Comment) -> str:
    # `comment.text` resolves to the active language's column, which can hold a
    # machine translation, or be empty when the comment was never normalized
    return (
        Comment.objects.rewrite(False)
        .filter(pk=comment.pk)
        .annotate(scanned_text=Substr(ORIGINAL_TEXT, 1, MAX_SCANNED_CHARS))
        .values_list("scanned_text", flat=True)
        .first()
        or ""
    )


def fetch_pangram_scores(text: str) -> dict:
    response = requests.post(
        PANGRAM_API_URL,
        headers={"x-api-key": settings.PANGRAM_API_KEY},
        json={"text": text},
        timeout=30,
    )
    response.raise_for_status()

    return response.json()


def run_comment_ai_detection(comment: Comment) -> CommentAIDetection | None:
    if not is_comment_eligible_for_ai_detection(comment):
        return None

    text = get_scanned_text(comment)

    if not text.strip():
        return None

    try:
        scores = fetch_pangram_scores(text)
    except Exception:
        logger.exception("Pangram AI detection failed for comment %s", comment.id)
        return None

    detection, _ = CommentAIDetection.objects.update_or_create(
        comment=comment,
        defaults={
            "fraction_ai": scores["fraction_ai"],
            "fraction_ai_assisted": scores["fraction_ai_assisted"],
            "fraction_human": scores["fraction_human"],
            "prediction": scores.get("prediction_short") or "",
            "scanned_chars": len(text),
        },
    )

    if detection.fraction_ai >= ALERT_FRACTION_AI_THRESHOLD:
        send_ai_comment_alert_email(comment, detection, text)

    return detection


def send_ai_comment_alert_email(
    comment: Comment, detection: CommentAIDetection, scanned_text: str
) -> None:
    recipients = settings.AI_COMMENT_DETECTION_ALERT_EMAILS

    if not recipients:
        return

    comment_url = build_post_comment_url(comment.on_post, comment.id)
    admin_url = build_frontend_url(f"/admin/comments/comment/{comment.id}/change/")

    send_email_async.send(
        subject=(
            f"Possible AI-generated comment from {comment.author.username} "
            f"({detection.fraction_ai:.0%} AI)"
        ),
        message=textwrap.dedent(
            f"""\
            Pangram flagged a comment by {comment.author.username} as possibly AI-generated.
            Treat this as a flag to review, not a verdict.

            AI: {detection.fraction_ai:.0%}
            AI-assisted: {detection.fraction_ai_assisted:.0%}
            Human: {detection.fraction_human:.0%}
            Prediction: {detection.prediction or "-"}
            Scanned: first {detection.scanned_chars} characters

            Comment: {comment_url}
            Admin: {admin_url}
            """
        )
        + "\n"
        + scanned_text,
        from_email=settings.EMAIL_HOST_USER,
        recipient_list=recipients,
    )
