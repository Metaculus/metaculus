from datetime import timedelta

from django.utils import timezone

from posts.models import Post
from projects.models import Project
from questions.models import Question
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.factories import create_question


def open_tournament_post(default_project: Project = None, **kwargs) -> Post:
    now = timezone.now()

    return factory_post(
        question=create_question(
            question_type=Question.QuestionType.BINARY,
            open_time=now - timedelta(days=1),
            scheduled_close_time=now + timedelta(days=1),
            scheduled_resolve_time=now + timedelta(days=1),
        ),
        default_project=default_project
        or factory_project(
            type=Project.ProjectTypes.TOURNAMENT, default_permission="forecaster"
        ),
        **kwargs,
    )
