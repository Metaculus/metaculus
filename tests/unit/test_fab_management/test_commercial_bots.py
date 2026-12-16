from datetime import datetime, timezone as dt_timezone

import pytest
from django.contrib.auth.models import Permission
from django.test import Client
from pytest_django.fixtures import SettingsWrapper
from django.urls import reverse

from fab_management.commercial_bots import (
    MatchStatus,
    match_pasted_rows,
    parse_pasted_rows,
)
from scoring.constants import ExclusionStatuses
from scoring.models import MedalExclusionRecord
from tests.unit.test_users.factories import factory_user
from users.models import User

URL = reverse("fab-commercial-bots")


@pytest.fixture
def owner() -> User:
    return factory_user(username="jane", email="Jane.Doe@example.com")


@pytest.fixture
def bot(owner: User) -> User:
    return factory_user(
        username="acme-forecaster",
        email="acme-bot@example.com",
        is_bot=True,
        is_primary_bot=True,
        bot_owner=owner,
    )


@pytest.fixture
def staff_client(settings: SettingsWrapper) -> Client:
    settings.STORAGES = {
        **settings.STORAGES,
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        },
    }
    staff = factory_user(username="staffer", is_staff=True)
    staff.user_permissions.add(
        Permission.objects.get(codename="add_medalexclusionrecord")
    )
    client = Client()
    client.force_login(staff)
    return client


def test_parse_pasted_rows_handles_order_separators_and_headers() -> None:
    rows = parse_pasted_rows(
        "Email\tBot Username on Metaculus\n"
        "Bot Username on Metaculus,Email\n"
        "jane@example.com\tacme-forecaster\n"
        "\n"
        "other-bot, sam@example.com\n"
        "just-a-name\n"
    )
    assert [(row.line_number, row.email, row.bot_name) for row in rows] == [
        (3, "jane@example.com", "acme-forecaster"),
        (5, "sam@example.com", "other-bot"),
        (6, "", ""),
    ]


def test_match_statuses(bot: User, owner: User) -> None:
    factory_user(username="acme-forecaster-v2", is_bot=True, bot_owner=owner)
    matches = match_pasted_rows(
        "jane.doe@EXAMPLE.com\tACME-forecaster\n"
        "someone-else@example.com\tacme-forecaster\n"
        "jane.doe@example.com\tmy-bot\n"
        "nobody@example.com\tjane\n"
        "nobody@example.com\tacme-forcaster\n"
        "nobody@example.com\tzzz\n"
        "not a row\n"
    )
    assert [match.status for match in matches] == [
        MatchStatus.MATCHED,
        MatchStatus.EMAIL_DIFFERS,
        MatchStatus.NAME_NOT_FOUND,
        MatchStatus.NAME_NOT_FOUND,
        MatchStatus.NAME_NOT_FOUND,
        MatchStatus.NO_MATCH,
        MatchStatus.UNREADABLE,
    ]
    matched, email_differs, by_email, by_owner_name, by_similar_name = matches[:5]
    assert matched.selected_bot_id == bot.id
    assert email_differs.selected_bot_id is None
    assert email_differs.candidates[0].bot == bot
    assert by_email.candidates[0].bot == bot
    assert by_email.candidates[0].reason == "Email matches"
    assert by_owner_name.candidates[0].reason == "Owner's username matches"
    assert by_similar_name.candidates[0].bot == bot
    assert by_similar_name.candidates[0].reason == "Similar name"


def test_view_requires_exclusion_permission() -> None:
    staff = factory_user(username="no-perm", is_staff=True)
    client = Client()
    client.force_login(staff)
    assert client.get(URL).status_code == 403


def test_review_then_create(staff_client: Client, bot: User) -> None:
    pasted_rows = "jane.doe@example.com\tacme-forecaster\nx@example.com\tzzz\n"
    review = staff_client.post(
        URL,
        {"action_name": "review", "pasted_rows": pasted_rows, "start_date": ""},
    )
    assert review.status_code == 200
    assert b"Matched" in review.content
    assert b"No match" in review.content

    create = staff_client.post(
        URL,
        {
            "action_name": "create",
            "pasted_rows": pasted_rows,
            "start_date": "2026-12-01",
            "bot_for_line_1": str(bot.id),
        },
    )
    assert create.status_code == 200
    bad_date = staff_client.post(
        URL,
        {
            "action_name": "create",
            "pasted_rows": pasted_rows,
            "start_date": "not-a-date",
            "bot_for_line_1": str(bot.id),
        },
    )
    assert bad_date.status_code == 200
    assert b"Nothing was saved" in bad_date.content
    record = MedalExclusionRecord.objects.get(user=bot)
    assert record.exclusion_type == MedalExclusionRecord.ExclusionTypes.COMMERCIAL_BOT
    assert record.exclusion_status == ExclusionStatuses.EXCLUDE_PRIZE_ONLY
    assert record.project is None and record.leaderboard is None
    assert record.start_time == datetime(2026, 12, 1, tzinfo=dt_timezone.utc)
    assert record.end_time is None
    assert "jane.doe@example.com" in record.notes

    staff_client.post(
        URL,
        {
            "action_name": "create",
            "pasted_rows": pasted_rows,
            "start_date": "2026-12-01",
            "bot_for_line_1": str(bot.id),
        },
    )
    assert MedalExclusionRecord.objects.filter(user=bot).count() == 1
    rereview = staff_client.post(
        URL,
        {"action_name": "review", "pasted_rows": pasted_rows, "start_date": ""},
    )
    assert b"Already excluded" in rereview.content
