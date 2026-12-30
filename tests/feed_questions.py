from datetime import timedelta
from typing import NamedTuple

from django.utils import timezone

from posts.models import Post
from projects.services.common import get_site_main_project
from questions.models import Question
from users.models import User


class FeedQuestions(NamedTuple):
    open_binary: Post
    closed_binary: Post
    open_numeric: Post


def create_feed_questions(author: User) -> FeedQuestions:
    now = timezone.now()
    project = get_site_main_project()

    def create(title, question_type, *, closed=False, **kwargs):
        question = Question.objects.create(
            title=title,
            type=question_type,
            open_time=now - timedelta(days=2),
            cp_reveal_time=now - timedelta(days=2),
            scheduled_close_time=now + timedelta(days=-1 if closed else 30),
            scheduled_resolve_time=now + timedelta(days=31),
            description="A question for testing the forecast feed.",
            resolution_criteria="This question resolves according to the published result.",
            **kwargs,
        )
        post = Post.objects.create(
            author=author,
            title=title,
            short_title=title,
            default_project=project,
            curation_status=Post.CurationStatus.APPROVED,
            published_at=now - timedelta(days=3),
            question=question,
        )
        post.update_pseudo_materialized_fields()
        return post

    return FeedQuestions(
        create("Will the next launch succeed?", Question.QuestionType.BINARY),
        create(
            "Did the previous launch succeed?",
            Question.QuestionType.BINARY,
            closed=True,
        ),
        create(
            "How many launches will succeed?",
            Question.QuestionType.NUMERIC,
            range_min=0,
            range_max=100,
            open_lower_bound=False,
            open_upper_bound=False,
            inbound_outcome_count=200,
        ),
    )
