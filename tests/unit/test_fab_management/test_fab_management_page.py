import re

from django.test import Client
from django.urls import reverse
from pytest_django.fixtures import SettingsWrapper

from tests.unit.test_users.factories import factory_user


def test_page_loads_and_buttons_submit_action_names(settings: SettingsWrapper) -> None:
    # CI runs with DEBUG=False, which selects the manifest static storage. Without
    # collectstatic, the admin base template's {% static %} tags would raise.
    settings.STORAGES = {
        **settings.STORAGES,
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        },
    }
    client = Client()
    client.force_login(factory_user(username="staffer", is_staff=True))

    response = client.get(reverse("fab-management"))

    assert response.status_code == 200
    assert re.findall(
        r'<button[^>]*\stype="submit"[^>]*\sname="action_name" value="(\w+)"',
        response.content.decode(),
    ) == ["publish_comments", "submit_dry", "submit"]
