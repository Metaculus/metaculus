import re

from django.test import Client
from django.urls import reverse
from pytest_django.fixtures import SettingsWrapper

from tests.unit.test_users.factories import factory_user


def test_page_loads_no_third_party_scripts(settings: SettingsWrapper) -> None:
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
    html = response.content.decode()
    script_sources = re.findall(r'<script[^>]*\ssrc="([^"]+)"', html)
    assert all(src.startswith("/static/") for src in script_sources), script_sources
    assert re.findall(r'name="action_name" value="(\w+)"', html) == [
        "publish_comments",
        "submit_dry",
        "submit",
    ]
