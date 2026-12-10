import requests
from django.conf import settings

from comments.models import Comment, CommentAIDetection
from posts.models import Post
from utils.email import send_notification_email_with_template
from utils.frontend import build_post_comment_url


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

    text = comment.text_original[:MAX_SCANNED_CHARS]

    if not text.strip():
        return None

    scores = fetch_pangram_scores(text)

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

    send_notification_email_with_template(
        recipients,
        f"Possible AI-generated comment from {comment.author.username} "
        f"({detection.fraction_ai:.0%} AI)",
        "emails/ai_comment_to_admins.html",
        context={
            "comment": comment,
            "detection": detection,
            "scanned_text": scanned_text,
            "comment_url": build_post_comment_url(comment.on_post, comment.id),
        },
    )
