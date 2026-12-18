from datetime import timedelta

import pytest
import re

from django.utils import timezone

from comments.utils import (
    USERNAME_PATTERN,
    get_mention_for_user,
    comment_extract_user_mentions,
)
from projects.models import Project
from projects.permissions import ObjectPermission
from tests.unit.test_comments.factories import factory_comment
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import factory_forecast
from tests.unit.test_users.factories import factory_user
from users.models import User


@pytest.mark.parametrize(
    "mention,actual_username",
    [
        ["@username", "username"],
        ["@(username)", "(username)"],
        ["@username.", "username"],
        ["@(user name)", "(user name)"],
    ],
)
def test_username_pattern(mention, actual_username):
    assert re.findall(USERNAME_PATTERN, mention)[0] == actual_username


@pytest.mark.parametrize(
    "mentions,expected",
    [
        [["user1", "moderators"], "user1"],
        [
            ["user2", "admins", "moderators", "predictors"],
            "predictors",
        ],
        [
            ["admins", "moderators", "curators"],
            "moderators",
        ],
        [
            ["admins", "curators"],
            "curators",
        ],
    ],
)
def test_get_mention_label_for_user(user1, mentions, expected):
    assert get_mention_for_user(user1, mentions) == expected


@pytest.mark.parametrize(
    "text,comment_author_username,expected_usernames,expected_mentions",
    [
        ["No mention", "admin", set(), set()],
        [
            "Wanna mention @mentioned_user",
            "admin",
            {"mentioned_user"},
            {"mentioned_user"},
        ],
        ["Wanna mention @predictors", "admin", {"forecaster"}, {"predictors"}],
        [
            "Wanna mention @mentioned_user and @predictors",
            "admin",
            {"mentioned_user", "forecaster"},
            {"mentioned_user", "predictors"},
        ],
        [
            "Wanna mention @curators",
            "admin",
            {"curator", "admin", "superuser"},
            {"curators"},
        ],
        ["Wanna mention @admins", "admin", {"admin", "superuser"}, {"admins"}],
        [
            "Wanna mention @admins @curators",
            "admin",
            {"curator", "admin", "superuser"},
            {"curators", "admins"},
        ],
        ["No mention", "forecaster", set(), set()],
        [
            "Wanna mention @mentioned_user",
            "forecaster",
            {"mentioned_user"},
            {"mentioned_user"},
        ],
        ["Wanna mention @predictors", "forecaster", set(), {"predictors"}],
        [
            "Wanna mention @mentioned_user and @predictors",
            "forecaster",
            {"mentioned_user"},
            {"mentioned_user", "predictors"},
        ],
        [
            "Wanna mention @curators",
            "forecaster",
            {"curator", "admin", "superuser"},
            {"curators"},
        ],
        ["Wanna mention @admins", "forecaster", {"admin", "superuser"}, {"admins"}],
        [
            "Wanna mention @admins @curators",
            "forecaster",
            {"curator", "admin", "superuser"},
            {"curators", "admins"},
        ],
    ],
)
def test_comment_extract_user_mentions(
    question_binary,
    text,
    comment_author_username,
    expected_usernames,
    expected_mentions,
):
    # Random user
    factory_user(username="mentioned_user")

    forecaster = factory_user(username="forecaster")
    curator = factory_user(username="curator")
    admin = factory_user(username="admin")
    # Superuser
    factory_user(username="superuser", is_superuser=True)

    post = factory_post(
        question=question_binary,
        default_project=factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
            override_permissions={
                curator: ObjectPermission.CURATOR,
                admin: ObjectPermission.ADMIN,
            },
        ),
    )
    factory_forecast(question=question_binary, author=forecaster)

    qs, mentions = comment_extract_user_mentions(
        factory_comment(
            author=User.objects.get(username=comment_author_username),
            on_post=post,
            text_original=text,
        )
    )

    assert {x.username for x in qs} == expected_usernames
    assert mentions == expected_mentions


@pytest.mark.parametrize(
    "permission", [ObjectPermission.ADMIN, ObjectPermission.CURATOR]
)
def test_group_mentions_ignore_privileged_defaults(
    question_binary, user1, user2, user_admin, permission
):
    project = factory_project(
        default_permission=permission,
        override_permissions={user2: ObjectPermission.ADMIN},
    )
    post = factory_post(question=question_binary, default_project=project)
    forecaster = factory_user(username="forecaster")
    factory_forecast(question=question_binary, author=forecaster)
    comment = factory_comment(
        author=user1,
        on_post=post,
        text_original="@admins @moderators @curators @predictors",
    )
    users, _ = comment_extract_user_mentions(comment)

    assert set(users) == {user2, user_admin}


@pytest.mark.django_db
def test_predictors_mention_excludes_withdrawn_forecasts(question_binary):
    """@predictors should only notify users with active (non-withdrawn) predictions."""
    active_forecaster = factory_user(username="active_forecaster")
    withdrawn_forecaster = factory_user(username="withdrawn_forecaster")
    admin = factory_user(username="admin")

    post = factory_post(
        question=question_binary,
        default_project=factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
            override_permissions={
                admin: ObjectPermission.ADMIN,
            },
        ),
    )

    # Active forecast (no end_time)
    factory_forecast(question=question_binary, author=active_forecaster)
    # Withdrawn forecast (end_time in the past, after start_time)
    factory_forecast(
        question=question_binary,
        author=withdrawn_forecaster,
        start_time=timezone.now() - timedelta(days=2),
        end_time=timezone.now() - timedelta(days=1),
    )

    qs, mentions = comment_extract_user_mentions(
        factory_comment(
            author=admin,
            on_post=post,
            text_original="Wanna mention @predictors",
        )
    )

    assert {x.username for x in qs} == {"active_forecaster"}
    assert mentions == {"predictors"}


@pytest.mark.django_db
def test_predictors_mention_includes_forecasts_active_at_post_close(question_binary):
    """A forecast that was still active when the post closed should be notified,
    even if its end_time is now in the past."""
    active_at_close = factory_user(username="active_at_close")
    ended_before_close = factory_user(username="ended_before_close")
    admin = factory_user(username="admin")

    now = timezone.now()
    post = factory_post(
        question=question_binary,
        default_project=factory_project(
            type=Project.ProjectTypes.TOURNAMENT,
            default_permission=ObjectPermission.FORECASTER,
            override_permissions={
                admin: ObjectPermission.ADMIN,
            },
        ),
    )
    # Close the post 10 days ago.
    post.actual_close_time = now - timedelta(days=10)
    post.save()

    # Forecast that was active at close (end_time after close, but before now).
    factory_forecast(
        question=question_binary,
        author=active_at_close,
        start_time=now - timedelta(days=20),
        end_time=now - timedelta(days=5),
    )
    # Forecast that ended before the post closed.
    factory_forecast(
        question=question_binary,
        author=ended_before_close,
        start_time=now - timedelta(days=20),
        end_time=now - timedelta(days=15),
    )

    qs, mentions = comment_extract_user_mentions(
        factory_comment(
            author=admin,
            on_post=post,
            text_original="Wanna mention @predictors",
        )
    )

    assert {x.username for x in qs} == {"active_at_close"}
    assert mentions == {"predictors"}
