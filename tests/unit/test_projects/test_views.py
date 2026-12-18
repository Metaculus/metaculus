from datetime import timedelta

import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone, translation
from rest_framework import status
from rest_framework.reverse import reverse
from rest_framework.test import APIClient

from projects.models import Project
from projects.permissions import ObjectPermission
from projects.services.common import get_project_permission_for_user
from questions.models import Question
from scoring.constants import ExclusionStatuses
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.factories import create_question
from tests.unit.test_users.factories import factory_user


class TestProjectCreate:
    @pytest.fixture
    def staff_client(self, create_client_for_user) -> APIClient:
        return create_client_for_user(factory_user(username="staff", is_staff=True))

    def create_project(self, client: APIClient, **extra_data):
        return client.post(
            reverse("project-create"),
            {
                "type": Project.ProjectTypes.QUESTION_SERIES,
                "name": "MiniBench",
                "slug": "minibench",
                "leaderboard_score_type": "spot_peer_tournament",
                **extra_data,
            },
            format="json",
        )

    @pytest.mark.parametrize("permission", ["admin", "curator", ""])
    def test_rejects_unsafe_default_permission(self, staff_client, permission):
        response = self.create_project(staff_client, default_permission=permission)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "default_permission" in response.data
        assert not Project.objects.filter(slug="minibench").exists()

    def test_sets_leaderboard_bot_exclusion_status(self, staff_client):
        response = self.create_project(
            staff_client, leaderboard_bot_exclusion_status=ExclusionStatuses.INCLUDE
        )

        assert response.status_code == status.HTTP_200_OK
        leaderboard = Project.objects.get(pk=response.data["id"]).primary_leaderboard
        assert leaderboard.bot_exclusion_status == ExclusionStatuses.INCLUDE
        assert leaderboard.score_type == "spot_peer_tournament"

        leaderboards_response = staff_client.get(
            reverse("project-leaderboard", kwargs={"project_id": response.data["id"]}),
            {"primary_only": True},
        )
        assert leaderboards_response.data[0]["bot_exclusion_status"] == (
            ExclusionStatuses.INCLUDE
        )
        assert leaderboards_response.data[0]["human_exclusion_status"] == (
            ExclusionStatuses.INCLUDE
        )

    def test_keeps_default_bot_exclusion_status_when_not_given(self, staff_client):
        response = self.create_project(staff_client)

        assert response.status_code == status.HTTP_200_OK
        leaderboard = Project.objects.get(pk=response.data["id"]).primary_leaderboard
        assert leaderboard.bot_exclusion_status == ExclusionStatuses.EXCLUDE_AND_SHOW

    def test_rejects_invalid_bot_exclusion_status(self, staff_client):
        response = self.create_project(
            staff_client, leaderboard_bot_exclusion_status=99
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert not Project.objects.filter(slug="minibench").exists()


class TestProjectUpdate:
    @pytest.fixture
    def community(self, user1):
        project = factory_project(
            type=Project.ProjectTypes.COMMUNITY,
            visibility=Project.Visibility.NOT_IN_MAIN_FEED,
            created_by=user1,
        )
        assert (
            get_project_permission_for_user(project, user=user1)
            == ObjectPermission.ADMIN
        )

        return project

    def update(self, client: APIClient, project: Project, data: dict):
        return client.patch(
            reverse("project-update", kwargs={"project_id": project.id}),
            data,
            format="json",
        )

    @pytest.mark.parametrize("permission", ["admin", "curator", ""])
    def test_personal_project_owner_cannot_grant_privileged_defaults(
        self, user1_client, user1, user2, permission
    ):
        project = factory_project(
            type=Project.ProjectTypes.PERSONAL_PROJECT,
            created_by=user1,
            default_permission=None,
        )
        response = self.update(
            user1_client, project, {"default_permission": permission}
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "default_permission" in response.data
        project.refresh_from_db()
        assert project.default_permission is None
        assert get_project_permission_for_user(project, user2) is None

    @pytest.mark.parametrize("permission", ["viewer", "forecaster", None])
    def test_project_admin_can_set_safe_defaults(
        self, user1_client, community, permission
    ):
        response = self.update(
            user1_client, community, {"default_permission": permission}
        )

        assert response.status_code == status.HTTP_200_OK
        community.refresh_from_db()
        assert community.default_permission == permission

    def test_project_admin_can_update_own_project(self, user1_client, community):
        response = self.update(
            user1_client,
            community,
            {
                "name": "Renamed",
                "visibility": Project.Visibility.UNLISTED,
                # Unchanged values are accepted, so a client can send
                # the whole object back
                "type": Project.ProjectTypes.COMMUNITY,
                "show_on_homepage": False,
            },
        )

        assert response.status_code == status.HTTP_200_OK
        community.refresh_from_db()
        assert community.name == "Renamed"
        assert community.visibility == Project.Visibility.UNLISTED

    @pytest.mark.parametrize(
        "field,value",
        [
            ("type", Project.ProjectTypes.SITE_MAIN),
            ("default_permission", ObjectPermission.ADMIN),
            ("default_permission", ObjectPermission.CURATOR),
            ("visibility", Project.Visibility.NORMAL),
            ("show_on_homepage", True),
            ("show_on_services_page", True),
            ("order", 5),
            ("prize_pool", "100000"),
            ("bot_leaderboard_status", Project.BotLeaderboardStatus.INCLUDE),
        ],
    )
    def test_project_admin_cannot_change_site_level_fields(
        self, user1_client, community, field, value
    ):
        before = getattr(community, field)
        assert before != value

        response = self.update(
            user1_client, community, {"name": "Renamed", field: value}
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert field in response.data
        community.refresh_from_db()
        assert getattr(community, field) == before
        assert community.name != "Renamed"

    def test_staff_project_admin_can_change_site_level_fields(
        self, create_client_for_user
    ):
        staff = factory_user(username="staff", is_staff=True)
        project = factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            visibility=Project.Visibility.NOT_IN_MAIN_FEED,
            override_permissions={staff.id: ObjectPermission.ADMIN},
        )

        response = self.update(
            create_client_for_user(staff),
            project,
            {"visibility": Project.Visibility.NORMAL, "show_on_homepage": True},
        )

        assert response.status_code == status.HTTP_200_OK
        project.refresh_from_db()
        assert project.visibility == Project.Visibility.NORMAL
        assert project.show_on_homepage

    def test_non_admin_cannot_update(self, user2_client, community):
        response = self.update(user2_client, community, {"name": "Renamed"})

        assert response.status_code == status.HTTP_403_FORBIDDEN


class TestInviteUsersToPrivateProject:
    def test_happy_path(self, user1, user1_client):
        user2 = factory_user(username="user2")
        user3 = factory_user(username="user3")

        project = factory_project(
            default_permission=None,
            override_permissions={user1.id: ObjectPermission.ADMIN},
        )
        url = reverse("project-members-invite", kwargs={"project_id": project.id})

        response = user1_client.post(
            url,
            {
                "usernames": [
                    "user3",
                    "user2",
                    # Invalid username
                    "user-404",
                ]
            },
            format="json",
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

        response = user1_client.post(
            url,
            {
                "usernames": [
                    "user3",
                    "user2",
                ]
            },
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED

        assert (
            get_project_permission_for_user(project, user=user2)
            == ObjectPermission.FORECASTER
        )
        assert (
            get_project_permission_for_user(project, user=user3)
            == ObjectPermission.FORECASTER
        )
        assert (
            get_project_permission_for_user(project, user=user1)
            == ObjectPermission.ADMIN
        )

    def test_no_access(self, user1, user1_client):
        project = factory_project(
            default_permission=None,
            override_permissions={user1.id: ObjectPermission.FORECASTER},
        )
        url = reverse("project-members-invite", kwargs={"project_id": project.id})

        response = user1_client.post(
            url,
            {
                "usernames": [
                    "user2",
                ]
            },
            format="json",
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN


def test_tournament_detail_timeline_skips_full_question_rows(anon_client, user1):
    project = factory_project(type=Project.ProjectTypes.TOURNAMENT, slug="egress-cup")
    factory_post(
        author=user1,
        default_project=project,
        question=create_question(
            question_type=Question.QuestionType.BINARY,
            scheduled_close_time=timezone.now() + timedelta(days=1),
            scheduled_resolve_time=timezone.now() + timedelta(days=2),
        ),
    )

    with CaptureQueriesContext(connection) as ctx:
        response = anon_client.get(f"/api/projects/tournaments/{project.slug}/")

    assert response.data["timeline"]["all_questions_closed"] is False
    assert not [
        q
        for q in ctx.captured_queries
        if '"questions_question"."description' in q["sql"]
    ]


@pytest.mark.parametrize("language", ["en", "es", "cs", "zh-TW"])
def test_tournaments_list_skips_unused_translation_columns(
    anon_client, mocker, language
):
    factory_project(
        type=Project.ProjectTypes.TOURNAMENT,
        default_permission=ObjectPermission.FORECASTER,
        content_original_lang="en",
        name_original="T",
        name_es="T es",
        description_original="D",
        description_cs="D cs",
        description_zh_TW="D zh-TW",
        subtitle_original="S",
        subtitle_pt="S pt",
    )
    url = "/api/projects/tournaments/"

    cache.clear()
    with translation.override(language), CaptureQueriesContext(connection) as ctx:
        response = anon_client.get(url, HTTP_ACCEPT_LANGUAGE=language)

    list_sql = next(
        q["sql"] for q in ctx.captured_queries if 'FROM "projects_project"' in q["sql"]
    )
    assert '"projects_project"."description",' not in list_sql

    mocker.patch(
        "projects.views.common.defer_unused_translations",
        side_effect=lambda queryset, *related: queryset,
    )
    cache.clear()
    with translation.override(language), CaptureQueriesContext(connection) as full_ctx:
        expected = anon_client.get(url, HTTP_ACCEPT_LANGUAGE=language)

    assert len(response.json()) == 1
    assert response.json() == expected.json()
    assert len(ctx.captured_queries) == len(full_ctx.captured_queries)
