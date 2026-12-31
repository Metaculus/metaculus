from collections.abc import Callable
from datetime import datetime, timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from django.utils.timezone import make_aware
from freezegun import freeze_time
from rest_framework import status
from rest_framework.reverse import reverse
from rest_framework.test import APIClient

from posts.models import Post, PostUserSnapshot, PostSubscription
from projects.models import Project
from projects.permissions import ObjectPermission
from projects.services.common import get_site_main_project
from questions.models import AggregateForecast, Question
from scoring.constants import ScoreTypes
from tests.feed_questions import create_feed_questions
from tests.unit.test_coherence.factories import factory_aggregate_coherence_link
from tests.unit.test_comments.factories import factory_comment
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_scoring.factories import factory_score
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import (
    create_conditional,
    create_question,
    factory_group_of_questions,
)
from tests.unit.test_users.factories import factory_user
from users.models import User


class TestPostCreate:
    url = reverse("post-create")

    def test_create__question(self, user1, user1_client):
        response = user1_client.post(
            self.url,
            {
                "title": "Question Post",
                "default_project": get_site_main_project().pk,
                "projects": {},
                "question": {
                    "title": "Question Post",
                    "description": "Question description",
                    "type": "numeric",
                    "possibilities": {"type": "binary"},
                    "resolution": "1.0",
                    "scaling": {
                        "range_min": 1,
                        "range_max": 100,
                        "zero_point": None,
                    },
                    "open_upper_bound": True,
                    "inbound_outcome_count": 200,
                    "open_time": "2024-04-01T00:00:00Z",
                    "scheduled_close_time": "2024-05-01T00:00:00Z",
                    "scheduled_resolve_time": "2024-05-02T00:00:00Z",
                },
            },
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED

        assert response.data["title"] == "Question Post"
        assert response.data["author_id"] == user1.id
        assert response.data["question"]["title"] == "Question Post"
        assert response.data["question"]["type"] == "numeric"
        assert response.data["question"]["scaling"]["range_min"] == 1
        assert response.data["question"]["scaling"]["range_max"] == 100
        assert (
            response.data["scheduled_resolve_time"]
            == response.data["question"]["scheduled_resolve_time"]
        )
        assert response.data["scheduled_close_time"] == "2024-05-01T00:00:00Z"
        # Resolving goes through the dedicated endpoint only
        assert response.data["question"]["resolution"] is None
        assert (
            response.data["question"]["scheduled_close_time"] == "2024-05-01T00:00:00Z"
        )

    def test_create__group(self, user1, user1_client):
        response = user1_client.post(
            self.url,
            {
                "title": "Post Of Group",
                "projects": {},
                "default_project": get_site_main_project().pk,
                "group_of_questions": {
                    "subquestions_order": "MANUAL",
                    "questions": [
                        {
                            "title": "Question #1",
                            "description": "Question description #1",
                            "type": "binary",
                            "possibilities": {"type": "binary"},
                            "resolution": "1.0",
                            "open_time": "2024-04-01T00:00:00Z",
                            "scheduled_close_time": "2024-05-01T00:00:00Z",
                            "scheduled_resolve_time": "2024-05-11T00:00:00Z",
                            "group_rank": 0,
                        },
                        {
                            "title": "Question #2",
                            "description": "Question description #1",
                            "type": "binary",
                            "possibilities": {"type": "binary"},
                            "resolution": "1.0",
                            "open_time": "2024-04-01T00:00:00Z",
                            "scheduled_close_time": "2024-05-05T00:00:00Z",
                            "scheduled_resolve_time": "2024-05-10T00:00:00Z",
                            "group_rank": 1,
                        },
                    ],
                },
            },
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED

        assert response.data["title"] == "Post Of Group"
        assert response.data["author_id"] == user1.id
        questions = response.data["group_of_questions"]["questions"]

        # Ensure take max dates of these data
        assert response.data["scheduled_close_time"] == "2024-05-05T00:00:00Z"
        assert response.data["scheduled_resolve_time"] == "2024-05-11T00:00:00Z"

        assert {q["title"] for q in questions} == {"Question #1", "Question #2"}

    def test_create__conditional(self, user1, user1_client):
        question = create_question(
            title_original="Condition Question",
            question_type=Question.QuestionType.BINARY,
            open_time=timezone.make_aware(datetime(2024, 3, 1)),
            scheduled_close_time=timezone.make_aware(datetime(2024, 5, 1)),
            scheduled_resolve_time=timezone.make_aware(datetime(2024, 5, 2)),
        )
        factory_post(
            author=user1, question=question, short_title_original="Condition URL Title"
        )

        question_numeric = create_question(
            title_original="Child Question",
            question_type=Question.QuestionType.NUMERIC,
            open_time=timezone.make_aware(datetime(2024, 3, 1)),
            scheduled_close_time=timezone.make_aware(datetime(2024, 4, 1)),
            scheduled_resolve_time=timezone.make_aware(datetime(2024, 4, 2)),
        )
        factory_post(
            author=user1,
            question=question_numeric,
            short_title_original="Child URL Title",
        )

        response = user1_client.post(
            self.url,
            {
                "default_project": get_site_main_project().pk,
                "projects": {},
                "conditional": {
                    "condition_id": question.id,
                    "condition_child_id": question_numeric.id,
                },
            },
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED

        assert response.data["title"] == "Condition Question → Child Question"
        assert response.data["short_title"] == "Conditional Child URL Title"
        assert response.data["author_id"] == user1.id
        assert (
            response.data["conditional"]["question_yes"]["title"]
            == "Condition Question (Yes) → Child Question"
        )
        assert response.data["conditional"]["question_yes"]["type"] == "numeric"
        assert (
            response.data["conditional"]["question_no"]["title"]
            == "Condition Question (No) → Child Question"
        )
        assert response.data["conditional"]["question_no"]["type"] == "numeric"
        assert response.data["scheduled_close_time"] == "2024-04-01T00:00:00Z"
        assert response.data["scheduled_resolve_time"] == "2024-05-02T00:00:00Z"

    @pytest.mark.parametrize(
        "payload",
        [
            {"group_of_questions": None},
            {"group_of_questions": []},
            {"group_of_questions": {"questions": None}},
            {"group_of_questions": {"questions": ["not an object"]}},
            {"question": "not an object"},
            {"question": {"title": "Question", "scaling": [1, 100]}},
        ],
    )
    def test_create__malformed_questions_payload(self, user1_client, payload):
        response = user1_client.post(
            self.url,
            {"title": "Post", "default_project": get_site_main_project().pk, **payload},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not Post.objects.filter(title="Post").exists()

    def test_create__is_public__true(self, user1, user2, user1_client):
        response = user1_client.post(
            self.url,
            {
                "title": "Question Post",
                "projects": {},
                "default_project": get_site_main_project().pk,
                "question": {
                    "title": "Question Post",
                    "description": "Question description",
                    "type": "numeric",
                    "possibilities": {"type": "binary"},
                    "resolution": "1.0",
                    "scaling": {
                        "range_min": 1,
                        "range_max": 100,
                        "zero_point": None,
                    },
                    "open_upper_bound": True,
                    "inbound_outcome_count": 200,
                    "open_time": "2024-04-01T00:00:00Z",
                    "scheduled_close_time": "2024-05-01T00:00:00Z",
                    "scheduled_resolve_time": "2024-05-02T00:00:00Z",
                },
            },
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED

        post_id = response.data["id"]
        Post.objects.filter(pk=post_id).update(
            curation_status=Post.CurationStatus.APPROVED,
            published_at=timezone.now(),
        )

        # Check is available for all users
        assert Post.objects.filter(id=post_id).filter_permission().exists()
        assert Post.objects.filter(id=post_id).filter_permission(user=user2).exists()
        assert Post.objects.filter(id=post_id).filter_permission(user=user1).exists()


class TestPostCreateActingUser:
    url = reverse("post-create")

    @staticmethod
    def payload(**kwargs: object) -> dict:
        return {
            "title": "Question Post",
            "default_project": get_site_main_project().pk,
            "question": {
                "title": "Question Post",
                "description": "Question description",
                "type": "binary",
                "possibilities": {"type": "binary"},
                "open_time": "2024-04-01T00:00:00Z",
                "scheduled_close_time": "2024-05-01T00:00:00Z",
                "scheduled_resolve_time": "2024-05-02T00:00:00Z",
            },
            **kwargs,
        }

    def test_superuser_by_username(
        self, user_admin_client: APIClient, user2: User
    ) -> None:
        response = user_admin_client.post(
            self.url,
            self.payload(acting_user=user2.username),
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert Post.objects.get(pk=response.data["id"]).author == user2
        assert response.data["author_username"] == user2.username

    def test_superuser_by_id(self, user_admin_client: APIClient, user2: User) -> None:
        response = user_admin_client.post(
            self.url,
            self.payload(acting_user=user2.id),
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert Post.objects.get(pk=response.data["id"]).author == user2
        assert response.data["author_id"] == user2.id

    def test_superuser_validates_project_as_requester(
        self, user_admin_client: APIClient, user2: User
    ) -> None:
        project_hidden_from_author = factory_project(
            type=Project.ProjectTypes.TOURNAMENT, default_permission=None
        )

        response = user_admin_client.post(
            self.url,
            self.payload(
                acting_user=user2.id,
                default_project=project_hidden_from_author.pk,
            ),
            format="json",
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["author_id"] == user2.id

    def test_user_can_act_as_own_bot(self, user1: User, user1_client: APIClient):
        bot = User.objects.create(
            email="own-bot@metaculus.com",
            username="own_bot",
            is_bot=True,
            bot_owner=user1,
        )

        response = user1_client.post(
            self.url, self.payload(acting_user=bot.username), format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert Post.objects.get(pk=response.data["id"]).author == bot

    def test_runner_can_act_as_metac_bot(
        self, metac_bot_runner_client: APIClient, metac_bot: User
    ):
        response = metac_bot_runner_client.post(
            self.url, self.payload(acting_user=metac_bot.id), format="json"
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert Post.objects.get(pk=response.data["id"]).author == metac_bot

    def test_user_cannot_act_as_other_account(
        self, user1_client: APIClient, user2: User
    ) -> None:
        response = user1_client.post(
            self.url,
            self.payload(acting_user=user2.id),
            format="json",
        )

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert not Post.objects.exists()

    def test_staff_non_superuser_cannot_act_as_other_account(
        self,
        create_client_for_user: Callable[[User | None], APIClient],
        user2: User,
    ) -> None:
        staff_user = User.objects.create(
            email="staff@metaculus.com", username="staff", is_staff=True
        )

        response = create_client_for_user(staff_user).post(
            self.url,
            self.payload(acting_user=user2.id),
            format="json",
        )

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert not Post.objects.exists()

    def test_superuser_unknown_username(self, user_admin_client: APIClient) -> None:
        response = user_admin_client.post(
            self.url,
            self.payload(acting_user="does_not_exist"),
            format="json",
        )

        assert response.status_code == status.HTTP_404_NOT_FOUND
        assert not Post.objects.exists()

    def test_superuser_unknown_id(self, user_admin_client: APIClient) -> None:
        response = user_admin_client.post(
            self.url,
            self.payload(acting_user=999999),
            format="json",
        )

        assert response.status_code == status.HTTP_404_NOT_FOUND
        assert not Post.objects.exists()

    def test_superuser_without_override_authors_self(
        self, user_admin: User, user_admin_client: APIClient
    ) -> None:
        response = user_admin_client.post(self.url, self.payload(), format="json")

        assert response.status_code == status.HTTP_201_CREATED
        assert response.data["author_id"] == user_admin.id


class TestPostUpdate:
    def test_dont_clear_tags(self, user1, user1_client):
        category = factory_project(type=Project.ProjectTypes.CATEGORY)
        tournament = factory_project(type=Project.ProjectTypes.TOURNAMENT)

        post = factory_post(
            author=user1,
            projects=[category, tournament],
            default_project=get_site_main_project(),
            curation_status=Post.CurationStatus.DRAFT,
        )

        category_updated = factory_project(type=Project.ProjectTypes.CATEGORY)

        data = {
            "categories": [category_updated.pk],
            "title": "Will SpaceX land people on Mars before 2030?",
            "short_title": "SpaceX Lands People on Mars by 2030",
        }
        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}), data, format="json"
        )

        assert response.status_code == 200

        post.refresh_from_db()

        # Assert other projects were not updated
        assert set(post.projects.all()) == {category_updated, tournament}
        # Ensure default project
        assert post.default_project == get_site_main_project()

    def test_approved_post_cannot_move_to_project_user_only_views(
        self, user1, user1_client
    ):
        own_project = factory_project(
            type=Project.ProjectTypes.COMMUNITY,
            override_permissions={user1.id: ObjectPermission.ADMIN},
        )
        tournament = factory_project(type=Project.ProjectTypes.TOURNAMENT)
        post = factory_post(
            author=user1,
            default_project=own_project,
            curation_status=Post.CurationStatus.APPROVED,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"default_project": tournament.pk},
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        post.refresh_from_db()
        assert post.default_project == own_project

    def test_approved_post_moves_to_project_user_curates(self, user1, user1_client):
        own_project = factory_project(
            type=Project.ProjectTypes.COMMUNITY,
            override_permissions={user1.id: ObjectPermission.ADMIN},
        )
        tournament = factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            override_permissions={user1.id: ObjectPermission.CURATOR},
        )
        post = factory_post(
            author=user1,
            default_project=own_project,
            curation_status=Post.CurationStatus.APPROVED,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"default_project": tournament.pk},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        post.refresh_from_db()
        assert post.default_project == tournament

    def test_draft_moves_to_project_user_only_views(self, user1, user1_client):
        tournament = factory_project(type=Project.ProjectTypes.TOURNAMENT)
        post = factory_post(
            author=user1,
            default_project=get_site_main_project(),
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"default_project": tournament.pk},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        post.refresh_from_db()
        assert post.default_project == tournament
        assert post.curation_status == Post.CurationStatus.DRAFT

    def test_approved_post_keeps_its_project_on_edit(self, user1, user1_client):
        own_project = factory_project(
            type=Project.ProjectTypes.COMMUNITY,
            override_permissions={user1.id: ObjectPermission.ADMIN},
        )
        post = factory_post(
            author=user1,
            default_project=own_project,
            curation_status=Post.CurationStatus.APPROVED,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"default_project": own_project.pk, "title": "Edited"},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK

    def test_approved_subquestion_without_dates(self, user_admin_client):
        now = timezone.now()
        dates = {
            "open_time": now,
            "cp_reveal_time": now,
            "scheduled_close_time": now + timedelta(days=1),
            "scheduled_resolve_time": now + timedelta(days=2),
        }
        question = create_question(question_type=Question.QuestionType.BINARY, **dates)
        post = factory_post(
            group_of_questions=factory_group_of_questions(questions=[question])
        )
        new_question = {"title": "New", "type": "binary", "label": "New", **dates}
        new_question["open_time"] = None

        response = user_admin_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {
                "title": "Group",
                "group_of_questions": {
                    "questions": [{"id": question.id}, new_question]
                },
            },
            format="json",
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert response.data["non_field_errors"] == [
            'Approved question "New" is missing: open time'
        ]
        assert post.group_of_questions.questions.count() == 1

    def test_update_does_not_set_resolution(self, user1, user1_client):
        question = create_question(question_type=Question.QuestionType.BINARY)
        post = factory_post(
            author=user1,
            question=question,
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"question": {"title": "Edited", "resolution": "yes"}},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        question.refresh_from_db()
        assert question.title == "Edited"
        assert question.resolution is None

    @pytest.mark.parametrize(
        "payload",
        [
            {"group_of_questions": None},
            {"group_of_questions": []},
            {"group_of_questions": {"questions": None}},
            {"group_of_questions": {"questions": ["not an object"]}},
            {"question": "not an object"},
            {"question": {"title": "Edited", "scaling": [1, 100]}},
            {"question": {"title": "Edited", "scaling": []}},
            {"question": {"title": "Edited", "scaling": ""}},
            {"question": {"title": "Edited", "scaling": False}},
            {"question": {"title": "Edited", "scaling": 0}},
        ],
    )
    def test_update__malformed_questions_payload(self, user1, user1_client, payload):
        question = create_question(question_type=Question.QuestionType.BINARY)
        post = factory_post(
            author=user1,
            question=question,
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}), payload, format="json"
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        question.refresh_from_db()
        assert question.title != "Edited"

    def test_update__non_object_body(self, user1, user1_client):
        question = create_question(question_type=Question.QuestionType.BINARY)
        post = factory_post(
            author=user1,
            question=question,
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}), ["title"], format="json"
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.parametrize("payload", [{}, {"scaling": None}])
    def test_update__keeps_bounds_without_scaling(self, user1, user1_client, payload):
        question = create_question(
            question_type=Question.QuestionType.NUMERIC,
            range_min=1,
            range_max=100,
            zero_point=0,
        )
        post = factory_post(
            author=user1,
            question=question,
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"question": {"title": "Edited", **payload}},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        question.refresh_from_db()
        assert question.title == "Edited"
        assert question.range_min == 1
        assert question.range_max == 100
        assert question.zero_point == 0

    def test_update__null_scaling(self, user1, user1_client):
        question = create_question(question_type=Question.QuestionType.BINARY)
        post = factory_post(
            author=user1,
            question=question,
            curation_status=Post.CurationStatus.DRAFT,
        )

        response = user1_client.put(
            reverse("post-update", kwargs={"pk": post.pk}),
            {"question": {"title": "Edited", "scaling": None}},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK
        question.refresh_from_db()
        assert question.title == "Edited"


def test_posts_list(anon_client):
    response = anon_client.get("/api/posts/")

    assert response.status_code == status.HTTP_200_OK
    assert response.data


def test_posts_list__open_binary(user1, user1_client):
    questions = create_feed_questions(user1)
    response = user1_client.get(
        reverse("post-list"),
        {"for_main_feed": "true", "forecast_type": "binary", "statuses": "open"},
    )

    assert response.status_code == status.HTTP_200_OK
    results = response.data["results"]
    assert [post["id"] for post in results] == [questions.open_binary.pk]
    assert results[0]["status"] == "open"
    assert results[0]["question"]["type"] == "binary"


def test_posts_list__filters(user1, user1_client):
    url = reverse("post-list")

    factory_post(
        author=user1,
        published_at=make_aware(
            datetime(2024, 10, 1),
        ),
        scheduled_resolve_time=make_aware(datetime(2024, 10, 14)),
    )

    assert len(user1_client.get(url).data["results"]) == 1
    assert (
        len(user1_client.get(f"{url}?published_at__lt=2024-10-01").data["results"]) == 0
    )
    assert (
        len(user1_client.get(f"{url}?published_at__lt=2024-10-02").data["results"]) == 1
    )
    assert (
        len(
            user1_client.get(f"{url}?scheduled_resolve_time__gte=2024-10-05").data[
                "results"
            ]
        )
        == 1
    )
    assert (
        len(
            user1_client.get(
                f"{url}?scheduled_resolve_time__gte=2024-10-05&scheduled_resolve_time__lt=2024-10-15"
            ).data["results"]
        )
        == 1
    )
    assert (
        len(
            user1_client.get(
                f"{url}?scheduled_resolve_time__gte=2024-10-05&scheduled_resolve_time__lt=2024-10-14"
            ).data["results"]
        )
        == 0
    )


def test_post_detail(anon_client, user1, user1_client):
    post = factory_post(
        author=user1,
        projects=[
            factory_project(
                name_original="Project: Forecaster",
                type=Project.ProjectTypes.TOURNAMENT,
                default_permission=ObjectPermission.FORECASTER,
            ),
            factory_project(
                name_original="Project: Viewer",
                type=Project.ProjectTypes.TOURNAMENT,
                default_permission=ObjectPermission.VIEWER,
            ),
            factory_project(
                name_original="Project: Private",
                type=Project.ProjectTypes.TOURNAMENT,
                default_permission=None,
                override_permissions={
                    user1.id: ObjectPermission.FORECASTER,
                },
            ),
        ],
    )

    url = f"/api/posts/{post.pk}/"
    response = anon_client.get(url)

    assert response.status_code == status.HTTP_200_OK

    # Check projects visibility
    assert {x["name"] for x in response.data["projects"]["tournament"]} == {
        "Project: Viewer",
        "Project: Forecaster",
    }

    # Test for authorized user
    response = user1_client.get(url)
    assert response.status_code == status.HTTP_200_OK

    # Check projects visibility
    assert {x["name"] for x in response.data["projects"]["tournament"]} == {
        "Project: Viewer",
        "Project: Forecaster",
        "Project: Private",
    }


def _count_queries(ctx, table: str) -> int:
    return sum(f'"{table}"' in q["sql"] for q in ctx.captured_queries)


@pytest.fixture()
def post_with_coherence_link(user1, post_binary_public):
    linked = factory_post(
        author=user1,
        question=create_question(question_type=Question.QuestionType.BINARY),
    )
    factory_aggregate_coherence_link(
        question1=post_binary_public.question, question2=linked.question
    )
    return post_binary_public


def test_post_detail_optional_sections(mocker, user1_client, post_with_coherence_link):
    # Movement runs a REPEATABLE READ block, which can't start inside a test transaction
    movement = mocker.patch(
        "posts.serializers.calculate_movement_for_questions", return_value={}
    )
    url = f"/api/posts/{post_with_coherence_link.pk}/"

    with CaptureQueriesContext(connection) as full_ctx:
        full = user1_client.get(url).data
    assert movement.call_count == 1

    with CaptureQueriesContext(connection) as slim_ctx:
        slim = user1_client.get(
            url,
            {
                "include_cp_history": "false",
                "include_movements": "false",
                "include_coherence": "false",
            },
        ).data
    assert movement.call_count == 1

    assert full["question"]["coherence_link_aggregations"]
    assert slim["question"]["coherence_link_aggregations"] is None
    assert not any("coherence" in q["sql"] for q in slim_ctx.captured_queries)
    # The history query is skipped, the latest-aggregate query remains
    assert _count_queries(full_ctx, "questions_aggregateforecast") == 2
    assert _count_queries(slim_ctx, "questions_aggregateforecast") == 1


def test_posts_list_include_coherence_false(user1_client, post_with_coherence_link):
    with CaptureQueriesContext(connection) as ctx:
        response = user1_client.get("/api/posts/", {"include_coherence": "false"})

    assert (
        response.data["results"][0]["question"]["coherence_link_aggregations"] is None
    )
    assert not any("coherence" in q["sql"] for q in ctx.captured_queries)


@pytest.mark.parametrize(
    "url",
    ["/api/posts/", "/api/posts/{pk}/", "/api2/questions/", "/api2/questions/{pk}/"],
)
def test_include_cp_scores_false(
    mocker, anon_client, post_binary_public, conditional_1, url
):
    mocker.patch("posts.serializers.calculate_movement_for_questions", return_value={})
    question = post_binary_public.question
    method = question.default_aggregation_method
    AggregateForecast.objects.create(
        question=question,
        method=method,
        start_time=timezone.now() - timedelta(days=1),
        forecast_values=[0.4, 0.6],
    )
    factory_score(
        question=question,
        aggregation_method=method,
        score_type=ScoreTypes.PEER,
        score=1.5,
    )
    # Its condition is `question`, so list pages also serialize condition scores
    factory_post(author=post_binary_public.author, conditional=conditional_1)
    url = url.format(pk=post_binary_public.pk)

    def get_score_data(params: dict) -> dict:
        data = anon_client.get(url, {"with_cp": "true", **params}).data
        posts = data["results"] if "results" in data else [data]
        post = next(p for p in posts if p["id"] == post_binary_public.pk)
        return post["question"]["aggregations"][method]["score_data"]

    assert get_score_data({})["peer_score"] == 1.5

    with CaptureQueriesContext(connection) as ctx:
        assert get_score_data({"include_cp_scores": "false"}) == {}
    assert _count_queries(ctx, "scoring_score") == 0
    assert _count_queries(ctx, "scoring_archivedscore") == 0


class TestPostDelete:
    @pytest.fixture
    def delete_as(self, create_client_for_user):
        def f(role: ObjectPermission, **kwargs) -> int:
            user = factory_user()
            post = factory_post(
                author=user if role == ObjectPermission.CREATOR else factory_user(),
                default_project=factory_project(
                    type=Project.ProjectTypes.TOURNAMENT,
                    default_permission=ObjectPermission.FORECASTER,
                    override_permissions=(
                        {user.id: role}
                        if role in (ObjectPermission.CURATOR, ObjectPermission.ADMIN)
                        else {}
                    ),
                ),
                **kwargs,
            )

            response = create_client_for_user(user).delete(
                f"/api/posts/{post.pk}/delete/"
            )

            is_deleted = response.status_code == status.HTTP_204_NO_CONTENT
            post.refresh_from_db()
            assert is_deleted == (post.curation_status == Post.CurationStatus.DELETED)
            return response.status_code

        return f

    @pytest.mark.parametrize(
        "role, expected",
        [
            (ObjectPermission.FORECASTER, 403),
            (ObjectPermission.CREATOR, 204),
            (ObjectPermission.CURATOR, 204),
            (ObjectPermission.ADMIN, 204),
        ],
    )
    @pytest.mark.parametrize(
        "curation_status",
        [
            Post.CurationStatus.DRAFT,
            Post.CurationStatus.PENDING,
            Post.CurationStatus.REJECTED,
        ],
    )
    def test_not_approved(self, delete_as, curation_status, role, expected):
        # Other users can't see a post that isn't approved, but get the same 403
        assert delete_as(role, curation_status=curation_status) == expected

    @pytest.mark.parametrize(
        "role, upcoming, opened, no_open_time",
        [
            (ObjectPermission.FORECASTER, 403, 403, 403),
            (ObjectPermission.CREATOR, 403, 403, 403),
            (ObjectPermission.CURATOR, 204, 403, 403),
            (ObjectPermission.ADMIN, 204, 204, 204),
        ],
    )
    def test_approved(self, delete_as, role, upcoming, opened, no_open_time):
        now = timezone.now()

        assert delete_as(role, open_time=now + timedelta(days=1)) == upcoming
        assert delete_as(role, open_time=now - timedelta(days=1)) == opened
        assert delete_as(role, open_time=None) == no_open_time


def test_post_view_event_api_view(user1, user1_client):
    post = factory_post(author=user1)
    factory_comment(on_post=post)

    assert not PostUserSnapshot.objects.filter(pk=post.pk).exists()

    with freeze_time("2024-06-01"):
        user1_client.post(reverse("post-mark-read", kwargs={"pk": post.pk}))

    snapshot = PostUserSnapshot.objects.filter(post_id=post.pk).get()
    assert snapshot.user_id == user1.id
    assert snapshot.comments_count == 1
    assert snapshot.viewed_at == make_aware(datetime(2024, 6, 1))

    factory_comment(on_post=post)

    # New view
    with freeze_time("2024-06-02"):
        user1_client.post(reverse("post-mark-read", kwargs={"pk": post.pk}))

    snapshot = PostUserSnapshot.objects.filter(post_id=post.pk).get()
    assert snapshot.user_id == user1.id
    assert snapshot.comments_count == 2
    assert snapshot.viewed_at == make_aware(datetime(2024, 6, 2))


@freeze_time("2024-09-17T12:44Z")
def test_post_subscriptions_update(user1, user1_client):
    post = factory_post(
        author=user1,
        published_at=make_aware(datetime(2024, 1, 1)),
        open_time=make_aware(datetime(2024, 1, 1)),
        scheduled_close_time=make_aware(datetime(2024, 6, 1)),
        scheduled_resolve_time=make_aware(datetime(2024, 6, 1)),
    )

    # Create subscriptions
    data = [
        {"type": "new_comments", "comments_frequency": 10},
        {"type": "status_change"},
        {"type": "milestone", "milestone_step": 0.2},
        {"type": "cp_change", "cp_change_threshold": 0.25},
        {
            "type": "specific_time",
            "next_trigger_datetime": "2024-10-13T16:59:14Z",
            "recurrence_interval": "",
        },
    ]

    url = reverse("post-subscriptions", kwargs={"pk": post.pk})
    response = user1_client.post(url, data, format="json")
    assert response.status_code == status.HTTP_201_CREATED

    qs = PostSubscription.objects.filter(post_id=post.pk, user=user1)
    assert qs.count() == 5

    created_new_comments = qs.get(type="new_comments")
    created_status_change = qs.get(type="status_change")
    qs.get(type="milestone")
    created_cp_change = qs.get(type="cp_change")
    created_specific_time = qs.get(type="specific_time")

    # Update subscriptions
    data = [
        # No change
        {
            "id": created_new_comments.pk,
            "type": "new_comments",
            "comments_frequency": 10,
        },
        # No change
        {"id": created_status_change.pk, "type": "status_change"},
        # CP change was changed
        {"id": created_cp_change.pk, "type": "cp_change", "cp_change_threshold": 0.4},
        # No change extra
        {
            "id": created_specific_time.pk,
            "type": "specific_time",
            "next_trigger_datetime": "2024-10-13T16:59:14Z",
            "recurrence_interval": "",
        },
        # Adding extra reminder
        {
            "next_trigger_datetime": "2024-10-15T16:59:14Z",
            "recurrence_interval": "7 00:00:00",
            "type": "specific_time",
        },
        # Milestone will be deleted
    ]

    with freeze_time("2024-09-17T13:44Z"):
        response = user1_client.post(url, data, format="json")
    assert response.status_code == status.HTTP_201_CREATED
    assert qs.count() == 5

    # Not changed
    updated_new_comments = qs.get(type="new_comments")
    assert updated_new_comments.edited_at == created_new_comments.edited_at
    assert (
        updated_new_comments.comments_frequency
        == created_new_comments.comments_frequency
        == 10
    )

    # TODO: remove create_at for specific time notification
    updated_status_change = qs.get(type="status_change")
    assert updated_status_change.edited_at == created_status_change.edited_at

    # CP changes
    updated_cp_change = qs.get(type="cp_change")
    assert updated_cp_change.pk != created_cp_change.pk
    assert updated_cp_change.edited_at != created_cp_change.edited_at
    assert updated_cp_change.cp_change_threshold == 0.4

    # Date changes
    updated_specific_time = qs.get(type="specific_time", pk=created_specific_time.pk)
    assert updated_specific_time.edited_at == created_specific_time.edited_at

    # And extra change:
    new_specific_time = qs.exclude(pk=created_specific_time.pk).get(
        type="specific_time"
    )
    assert str(new_specific_time.recurrence_interval) == "7 days, 0:00:00"

    assert not qs.filter(type="milestone").exists()

    # And then delete specific time notification
    # Update subscriptions
    data = [
        {
            "id": created_new_comments.pk,
            "type": "new_comments",
            "comments_frequency": 10,
        },
        {"id": created_status_change.pk, "type": "status_change"},
        {"id": created_cp_change.pk, "type": "cp_change", "cp_change_threshold": 0.4},
        # Keep extra reminder
        {
            "id": new_specific_time.pk,
            "next_trigger_datetime": "2024-10-15T16:59:14Z",
            "recurrence_interval": "7 00:00:00",
            "type": "specific_time",
        },
    ]
    response = user1_client.post(url, data, format="json")
    assert response.status_code == status.HTTP_201_CREATED
    assert qs.count() == 4

    assert qs.get(type="specific_time").pk == new_specific_time.pk


@freeze_time("2024-11-17T12:00Z")
def test_approve_post(user1, user1_client, question_binary):
    tournament = factory_project(
        type=Project.ProjectTypes.TOURNAMENT,
        override_permissions={user1.pk: ObjectPermission.ADMIN},
    )
    post = factory_post(
        author=user1,
        curation_status=Post.CurationStatus.PENDING,
        default_project=tournament,
        question=question_binary,
    )

    url = reverse("post-approve", kwargs={"pk": post.pk})
    response = user1_client.post(
        url,
        {
            "published_at": "2024-11-17T11:00Z",
            "open_time": "2024-11-17T11:00Z",
            "cp_reveal_time": "2024-11-18T11:00Z",
            "scheduled_close_time": "2024-11-19T11:00Z",
            "scheduled_resolve_time": "2024-11-19T11:00Z",
        },
    )
    assert response.status_code == status.HTTP_204_NO_CONTENT

    post.refresh_from_db()

    assert post.question.open_time == make_aware(datetime(2024, 11, 17, 11))
    assert post.question.cp_reveal_time == make_aware(datetime(2024, 11, 18, 11))
    assert post.open_time == make_aware(datetime(2024, 11, 17, 11))

    # Approve again
    response = user1_client.post(
        url,
        {
            "published_at": "2024-11-17T11:00Z",
            "open_time": "2024-11-17T11:00Z",
            "cp_reveal_time": "2024-11-18T11:00Z",
            "scheduled_close_time": "2024-11-19T11:00Z",
            "scheduled_resolve_time": "2024-11-19T11:00Z",
        },
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@freeze_time("2024-11-17T12:00Z")
@pytest.mark.parametrize(
    "approval_open_time,expected_open_time,expected_status",
    [
        # Future approval open time must be respected
        (
            "2024-11-18T18:00Z",
            make_aware(datetime(2024, 11, 18, 18)),
            Post.CurationStatus.APPROVED,
        ),
        # Approval open time earlier than inherited one does not override it
        (
            "2024-11-01T00:00Z",
            make_aware(datetime(2024, 11, 10)),
            Post.PostStatusChange.OPEN,
        ),
    ],
)
def test_approve_post__conditional(
    user1, user1_client, approval_open_time, expected_open_time, expected_status
):
    tournament = factory_project(
        type=Project.ProjectTypes.TOURNAMENT,
        override_permissions={user1.pk: ObjectPermission.ADMIN},
    )
    # Parent questions are already open
    dates = {
        "open_time": make_aware(datetime(2024, 11, 10)),
        "cp_reveal_time": make_aware(datetime(2024, 11, 10)),
        "scheduled_close_time": make_aware(datetime(2025, 1, 1)),
        "scheduled_resolve_time": make_aware(datetime(2025, 1, 1)),
    }
    condition = create_question(question_type=Question.QuestionType.BINARY, **dates)
    factory_post(question=condition)
    condition_child = create_question(
        question_type=Question.QuestionType.BINARY, **dates
    )
    factory_post(question=condition_child)

    post = factory_post(
        author=user1,
        curation_status=Post.CurationStatus.PENDING,
        default_project=tournament,
        conditional=create_conditional(
            condition=condition,
            condition_child=condition_child,
            # Sub-questions inherit dates (except cp_reveal_time)
            # from condition_child, see clone_question
            question_yes=create_question(
                question_type=Question.QuestionType.BINARY,
                **{**dates, "cp_reveal_time": None},
            ),
            question_no=create_question(
                question_type=Question.QuestionType.BINARY,
                **{**dates, "cp_reveal_time": None},
            ),
        ),
    )

    response = user1_client.post(
        reverse("post-approve", kwargs={"pk": post.pk}),
        {
            "published_at": "2024-11-17T12:00Z",
            "open_time": approval_open_time,
            "cp_reveal_time": "2024-11-19T18:00Z",
            "scheduled_close_time": "2024-12-01T00:00Z",
            "scheduled_resolve_time": "2024-12-01T00:00Z",
        },
    )
    assert response.status_code == status.HTTP_204_NO_CONTENT

    post.refresh_from_db()
    conditional = post.conditional

    for question in (conditional.question_yes, conditional.question_no):
        question.refresh_from_db()
        assert question.open_time == expected_open_time
        assert question.cp_reveal_time == make_aware(datetime(2024, 11, 19, 18))
        # Pre-filled close/resolve times are kept
        assert question.scheduled_close_time == make_aware(datetime(2025, 1, 1))

    assert post.open_time == expected_open_time
    assert post.status == expected_status


def test_repost(user1, user1_client, user2, user2_client, question_binary):
    default_project = factory_project(
        type=Project.ProjectTypes.TOURNAMENT,
        override_permissions={user1.pk: ObjectPermission.ADMIN},
    )

    post = factory_post(
        author=user1,
        curation_status=Post.CurationStatus.PENDING,
        default_project=default_project,
        question=question_binary,
    )

    target_tournament = factory_project(
        type=Project.ProjectTypes.TOURNAMENT,
        override_permissions={user1.pk: ObjectPermission.CURATOR},
    )

    url = reverse("post-repost", kwargs={"pk": post.pk})

    # Case 1: user2 does not have permissions to repost
    response = user2_client.post(url, {"project_id": target_tournament.pk})
    assert response.status_code == status.HTTP_403_FORBIDDEN

    # Case 2: post already has this project
    response = user1_client.post(url, {"project_id": default_project.pk})
    assert response.status_code == status.HTTP_204_NO_CONTENT
    post.refresh_from_db()
    assert default_project not in post.projects.all()
    assert post.default_project == default_project

    # Case 3: user successfully reposts
    response = user1_client.post(url, {"project_id": target_tournament.pk})
    assert response.status_code == status.HTTP_204_NO_CONTENT
    post.refresh_from_db()
    assert target_tournament in post.projects.all()


class TestRemoveFromProject:
    @pytest.fixture()
    def other_project(self):
        return factory_project(type=Project.ProjectTypes.TOURNAMENT)

    @pytest.fixture()
    def post(self, user1, question_binary, other_project):
        return factory_post(
            author=user1,
            curation_status=Post.CurationStatus.APPROVED,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT,
                override_permissions={user1.pk: ObjectPermission.ADMIN},
            ),
            projects=[other_project],
            question=question_binary,
        )

    def remove(self, client, post, data):
        url = reverse("remove-post-from-project", kwargs={"pk": post.pk})
        return client.post(url, data, format="json")

    @pytest.mark.parametrize("target_permission", [None, ObjectPermission.FORECASTER])
    def test_requires_permission_on_target_project(
        self, user1, user1_client, post, other_project, target_permission
    ):
        if target_permission:
            other_project.override_permissions.through.objects.create(
                project=other_project, user=user1, permission=target_permission
            )

        response = self.remove(user1_client, post, {"project_id": other_project.pk})

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert other_project in post.projects.all()

    def test_requires_edit_permission_on_post(
        self, user2, user2_client, post, other_project
    ):
        other_project.override_permissions.through.objects.create(
            project=other_project, user=user2, permission=ObjectPermission.CURATOR
        )

        response = self.remove(user2_client, post, {"project_id": other_project.pk})

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert other_project in post.projects.all()

    @pytest.mark.parametrize(
        "target_permission", [ObjectPermission.CURATOR, ObjectPermission.ADMIN]
    )
    def test_removes_only_the_target_project(
        self, user1, user1_client, post, other_project, target_permission
    ):
        kept_project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
        post.projects.add(kept_project)
        other_project.override_permissions.through.objects.create(
            project=other_project, user=user1, permission=target_permission
        )

        response = self.remove(user1_client, post, {"project_id": other_project.pk})

        assert response.status_code == status.HTTP_200_OK
        assert list(post.projects.all()) == [kept_project]

    @pytest.mark.parametrize("data", [{}, {"project_id": "abc"}])
    def test_rejects_invalid_project_id(self, user1_client, post, other_project, data):
        response = self.remove(user1_client, post, data)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert other_project in post.projects.all()


def test_post_vote(user1, user1_client, user2_client, post_binary_public):
    url = reverse("post-vote", kwargs={"pk": post_binary_public.pk})

    def make_vote(client, direction):
        response = client.post(url, {"direction": direction}, format="json")
        assert response.status_code == status.HTTP_200_OK

        return response.json()["score"]

    assert make_vote(user1_client, 1) == 1
    assert make_vote(user1_client, 1) == 1
    assert make_vote(user1_client, None) == 0
    assert make_vote(user1_client, -1) == -1
    assert make_vote(user2_client, -1) == -2
    assert make_vote(user2_client, 1) == 0


@pytest.mark.parametrize("owned_by_author", [True, False])
def test_post_vote__bot(
    user1, post_binary_public, create_client_for_user, owned_by_author
):
    owner = post_binary_public.author if owned_by_author else factory_user()
    bot = factory_user(is_bot=True, bot_owner=owner)
    url = reverse("post-vote", kwargs={"pk": post_binary_public.pk})

    response = create_client_for_user(bot).post(url, {"direction": 1}, format="json")

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert not post_binary_public.votes.exists()
    post_binary_public.refresh_from_db()
    assert post_binary_public.vote_score == 0


def test_post_vote__private(user1, user1_client, user2_client):
    """
    Ensure users can't vote on post they don't have access to
    """

    private_post = factory_post(
        author=user1,
        default_project=factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=None,
        ),
    )
    url = reverse("post-vote", kwargs={"pk": private_post.pk})

    # Allowed
    response = user1_client.post(url, {"direction": 1}, format="json")
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["score"] == 1

    # Denied
    response = user2_client.post(url, {"direction": 1}, format="json")
    assert response.status_code == status.HTTP_403_FORBIDDEN


class TestPostNewsHotnessBreakdown:
    def _url(self, post):
        return reverse("post-news-hotness", kwargs={"pk": post.pk})

    def test_requires_admin(self, user1, user1_client, anon_client):
        post = factory_post(author=user1)
        url = self._url(post)

        assert anon_client.get(url).status_code in (
            status.HTTP_401_UNAUTHORIZED,
            status.HTTP_403_FORBIDDEN,
        )
        assert user1_client.get(url).status_code == status.HTTP_403_FORBIDDEN

    def test_admin_gets_breakdown(self, user1, user_admin_client):
        post = factory_post(author=user1)

        response = user_admin_client.get(self._url(post))

        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["news_hotness"] == 0
        assert data["articles"] == []


class TestPostDetailActingUser:
    @pytest.fixture()
    def forecast_start_time(self):
        return timezone.now() - timedelta(days=2)

    @pytest.fixture()
    def bot_post(self, user1, metac_bot, forecast_start_time):
        """
        Open question in a private tournament only the metac bot can forecast in,
        with one forecast by the bot.
        """

        question = create_question(
            question_type=Question.QuestionType.BINARY,
            open_time=timezone.now() - timedelta(days=10),
            scheduled_close_time=timezone.now() + timedelta(days=10),
        )
        post = factory_post(
            author=user1,
            question=question,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT,
                default_permission=None,
                override_permissions={metac_bot.id: ObjectPermission.FORECASTER},
            ),
        )
        question.user_forecasts.create(
            author=metac_bot, probability_yes=0.6, start_time=forecast_start_time
        )
        PostUserSnapshot.update_last_forecast_date(post=post, user=metac_bot)

        return post

    def detail_url(self, post):
        return reverse("post-detail", kwargs={"pk": post.pk})

    def test_detail_as_metac_bot(
        self,
        transactional_db,
        metac_bot_runner_client,
        metac_bot,
        bot_post,
        forecast_start_time,
    ):
        response = metac_bot_runner_client.get(
            self.detail_url(bot_post), {"acting_user": metac_bot.username}
        )

        assert response.status_code == status.HTTP_200_OK
        my_forecasts = response.data["question"]["my_forecasts"]
        assert len(my_forecasts["history"]) == 1
        assert my_forecasts["latest"]["start_time"] == forecast_start_time.timestamp()

    def test_detail_without_override_uses_requester(
        self, metac_bot_runner_client, bot_post
    ):
        response = metac_bot_runner_client.get(self.detail_url(bot_post))

        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_detail_does_not_widen_bot_visibility(
        self, user1, metac_bot_runner_client, metac_bot
    ):
        post = factory_post(
            author=user1,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT, default_permission=None
            ),
        )

        response = metac_bot_runner_client.get(
            self.detail_url(post), {"acting_user": metac_bot.id}
        )

        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_denied_targets(
        self,
        anon_client,
        metac_bot_runner_client,
        user2_client,
        user2,
        metac_bot,
        bot_post,
    ):
        url = self.detail_url(bot_post)

        # Runner can't act as a non-metac account, or one that doesn't exist
        for user_id in (user2.id, 999999):
            response = metac_bot_runner_client.get(url, {"acting_user": user_id})
            assert response.status_code == status.HTTP_403_FORBIDDEN

        # Accounts without the capability can't act as metac bots
        for client in (user2_client, anon_client):
            response = client.get(url, {"acting_user": metac_bot.id})
            assert response.status_code == status.HTTP_403_FORBIDDEN
