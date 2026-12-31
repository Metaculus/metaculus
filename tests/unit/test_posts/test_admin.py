from django.test import Client
from django.urls import reverse

from posts.models import Post
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_users.factories import factory_user


def test_update_cached_fields_requires_post(mocker) -> None:
    update = mocker.patch.object(Post, "update_pseudo_materialized_fields")
    admin_user = factory_user(username="admin", is_staff=True, is_superuser=True)
    staffer = factory_user(username="staffer", is_staff=True, is_superuser=False)
    post = factory_post(author=admin_user)
    url = reverse("admin:posts_post_update_pseudo_materialized_fields", args=[post.pk])

    client = Client()
    client.force_login(staffer)
    assert client.post(url).status_code == 403

    csrf_client = Client(enforce_csrf_checks=True)
    csrf_client.force_login(admin_user)
    assert csrf_client.post(url).status_code == 403

    client.force_login(admin_user)
    assert client.get(url).status_code == 405
    update.assert_not_called()

    assert client.post(url).status_code == 302
    update.assert_called_once_with()
