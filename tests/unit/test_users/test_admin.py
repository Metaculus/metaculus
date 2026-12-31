from django.contrib.admin.models import LogEntry
from django.test import Client
from django.urls import reverse

from tests.unit.test_comments.factories import factory_comment
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_users.factories import factory_user


def test_privatize_comments() -> None:
    bot = factory_user(username="bot", is_bot=True)
    human = factory_user(username="human", is_bot=False)
    comment = factory_comment(
        author=bot, on_post=factory_post(author=human), is_private=False
    )
    admin_user = factory_user(username="admin", is_staff=True, is_superuser=True)
    staffer = factory_user(username="staffer", is_staff=True, is_superuser=False)
    url = reverse("admin:privatize-user-comments", args=[bot.pk])
    human_url = reverse("admin:privatize-user-comments", args=[human.pk])

    client = Client()
    client.force_login(staffer)
    assert client.post(url).status_code == 403

    csrf_client = Client(enforce_csrf_checks=True)
    csrf_client.force_login(admin_user)
    assert csrf_client.post(url).status_code == 403

    client.force_login(admin_user)
    assert client.get(url).status_code == 405
    assert client.post(human_url).status_code == 404
    comment.refresh_from_db()
    assert not comment.is_private

    assert client.post(url).status_code == 302
    comment.refresh_from_db()
    assert comment.is_private
    assert LogEntry.objects.get().object_id == str(bot.pk)
