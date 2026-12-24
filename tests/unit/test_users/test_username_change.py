from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.reverse import reverse

from tests.unit.test_users.factories import factory_user


def renames(*days_ago: int) -> list[tuple[str, str]]:
    """Entries in the order User.update_username appends them: oldest first"""

    return [
        (f"old_name_{days}", (timezone.now() - timedelta(days=days)).isoformat())
        for days in days_ago
    ]


@pytest.mark.parametrize(
    "old_usernames,allowed",
    [
        ([], True),
        (renames(181), True),
        (renames(10), False),
        # The latest rename counts, not the first one
        (renames(400, 10), False),
        (renames(400, 181), True),
    ],
)
@pytest.mark.parametrize("is_bot", [False, True])
def test_username_change_limit(
    user1, create_client_for_user, old_usernames, allowed, is_bot
):
    client = create_client_for_user(user1)

    if is_bot:
        user = factory_user(username="my_bot", is_bot=True, bot_owner=user1)
        send, url = client.patch, reverse("update-bot", kwargs={"pk": user.pk})
    else:
        user = user1
        send, url = client.post, reverse("user-change-username")

    user.old_usernames = old_usernames
    user.save()
    username = user.username

    response = send(url, {"username": "new_name"}, format="json")

    user.refresh_from_db()
    if allowed:
        assert response.status_code == status.HTTP_200_OK
        assert user.username == "new_name"
        assert user.old_usernames[-1][0] == username
    else:
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert user.username == username
