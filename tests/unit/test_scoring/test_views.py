from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.reverse import reverse

from scoring.constants import ExclusionStatuses, LeaderboardScoreTypes
from scoring.models import Leaderboard, LeaderboardEntry
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_users.factories import factory_user


def test_leaderboard_entries_skip_private_user_columns(anon_client, user1):
    project = factory_project()
    project.primary_leaderboard = Leaderboard.objects.create(
        project=project, score_type=LeaderboardScoreTypes.PEER_TOURNAMENT
    )
    project.save()
    LeaderboardEntry.objects.create(
        leaderboard=project.primary_leaderboard, user=user1, score=1, medal="gold"
    )

    with CaptureQueriesContext(connection) as ctx:
        leaderboards = anon_client.get(
            reverse("project-leaderboard", kwargs={"project_id": project.id})
        ).data
        medals = anon_client.get(reverse("user-medals"), {"userId": user1.id}).data

    assert leaderboards[0]["entries"][0]["user"]["username"] == "user1"
    assert medals[0]["user"]["username"] == "user1"
    assert not [
        q for q in ctx.captured_queries if '"users_user"."password"' in q["sql"]
    ]


class TestProjectLeaderboardExcludedEntries:
    def setup_leaderboard(self, excluded_user):
        project = factory_project()
        project.primary_leaderboard = Leaderboard.objects.create(
            project=project, score_type=LeaderboardScoreTypes.PEER_TOURNAMENT
        )
        project.save()

        for status in ExclusionStatuses:
            LeaderboardEntry.objects.create(
                leaderboard=project.primary_leaderboard,
                user=(
                    excluded_user
                    if status == ExclusionStatuses.EXCLUDE
                    else factory_user()
                ),
                score=1,
                exclusion_status=status,
            )

        return reverse("project-leaderboard", kwargs={"project_id": project.id})

    @staticmethod
    def statuses(response):
        return sorted(e["exclusion_status"] for e in response.data[0]["entries"])

    def test_hidden_from_other_users(self, user1, anon_client, user2_client):
        url = self.setup_leaderboard(excluded_user=user1)
        visible = sorted(s for s in ExclusionStatuses if s != ExclusionStatuses.EXCLUDE)

        assert self.statuses(anon_client.get(url)) == visible
        assert self.statuses(user2_client.get(url)) == visible

    def test_shown_to_the_entry_owner_and_staff(
        self, user1, user1_client, create_client_for_user
    ):
        url = self.setup_leaderboard(excluded_user=user1)
        staff_client = create_client_for_user(factory_user(is_staff=True))

        assert self.statuses(user1_client.get(url)) == sorted(ExclusionStatuses)
        assert self.statuses(staff_client.get(url)) == sorted(ExclusionStatuses)
