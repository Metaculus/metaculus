from django.test import Client
from django.urls import reverse
from django_dramatiq.models import Task
from dramatiq import Message
from pytest_django.fixtures import SettingsWrapper

from tests.unit.test_users.factories import factory_user


def get_task_page(settings: SettingsWrapper, **options) -> str:
    # The admin base template needs collectstatic with the default manifest storage
    settings.STORAGES = {
        **settings.STORAGES,
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        },
    }
    message = Message(
        queue_name="default",
        actor_name="example",
        args=(),
        kwargs={"subject": "<b>subject</b>"},
        options=options,
    )
    task = Task.tasks.create_or_update_from_message(message)
    client = Client()
    client.force_login(
        factory_user(username="staffer", is_staff=True, is_superuser=True)
    )

    response = client.get(reverse("admin:django_dramatiq_task_change", args=[task.pk]))

    assert response.status_code == 200
    return response.content.decode()


def test_task_page(settings: SettingsWrapper) -> None:
    html = get_task_page(settings, traceback="ValueError: <b>error</b>")

    assert "<b>" not in html
    assert "&quot;subject&quot;: &quot;&lt;b&gt;subject&lt;/b&gt;&quot;" in html
    assert "<pre>ValueError: &lt;b&gt;error&lt;/b&gt;</pre>" in html


def test_task_page_without_traceback(settings: SettingsWrapper) -> None:
    html = get_task_page(settings)

    assert "&quot;subject&quot;: &quot;&lt;b&gt;subject&lt;/b&gt;&quot;" in html
    assert html.count("<pre>") == 1
