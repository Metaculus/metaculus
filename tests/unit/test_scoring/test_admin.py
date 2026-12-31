import pytest
from django.test import Client
from django.urls import reverse
from django_dynamic_fixture import G

from scoring.models import Leaderboard
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_users.factories import factory_user


@pytest.mark.parametrize(
    "name,options",
    [
        ("run_update", {}),
        ("run_force_update", {"force_update": True}),
        ("run_force_finalize", {"force_update": True, "force_finalize": True}),
    ],
)
def test_leaderboard_actions_require_post(mocker, name: str, options: dict) -> None:
    update = mocker.patch("scoring.admin.update_project_leaderboard")
    leaderboard = G(Leaderboard, project=factory_project())
    url = reverse(f"admin:scoring_leaderboard_{name}", args=[leaderboard.pk])
    admin_user = factory_user(username="admin", is_staff=True, is_superuser=True)

    client = Client()
    client.force_login(admin_user)
    csrf_client = Client(enforce_csrf_checks=True)
    csrf_client.force_login(admin_user)

    assert client.get(url).status_code == 405
    assert csrf_client.post(url).status_code == 403
    update.assert_not_called()

    assert client.post(url).status_code == 302
    update.assert_called_once_with(leaderboard.project, leaderboard, **options)
