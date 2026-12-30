from django.contrib.admin.models import LogEntry
from django.core.cache import cache
from rest_framework.reverse import reverse

URL = reverse("admin-users-lookup")


def test_admin_users_lookup(
    user1, user2, user_admin, user1_client, user_admin_client, anon_client
):
    cache.delete_many([f"throttle_user_lookup_{u.pk}" for u in (user1, user_admin)])

    user1.is_staff = True
    user1.save()
    assert anon_client.get(URL, {"ids": user2.id}).status_code in (401, 403)
    assert user1_client.get(URL, {"ids": user2.id}).status_code == 403

    response = user_admin_client.get(URL, {"ids": [user1.id, user2.id]})
    assert [u["email"] for u in response.data] == [user1.email, user2.email]
    log_entry = LogEntry.objects.get(user=user_admin)
    assert str([user1.id, user2.id]) in log_entry.change_message

    response = user_admin_client.get(URL, {"usernames": ["USER2", "missing"]})
    assert [u["id"] for u in response.data] == [user2.id]

    assert user_admin_client.get(URL).status_code == 400
    assert user_admin_client.get(URL, {"ids": list(range(101))}).status_code == 400

    for _ in range(16):
        assert user_admin_client.get(URL, {"ids": user2.id}).status_code == 200
    assert user_admin_client.get(URL, {"ids": user2.id}).status_code == 429
