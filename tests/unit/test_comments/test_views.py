from datetime import timedelta
from urllib.parse import urlencode

import pytest  # noqa
from django.urls import reverse
from django.utils import timezone
from django_dynamic_fixture import G
from freezegun import freeze_time

from comments.constants import COMMENT_TEXT_MAX_LENGTH
from comments.models import (
    Comment,
    KeyFactorBaseRate,
    KeyFactorDriver,
    KeyFactor,
    KeyFactorNews,
    KeyFactorVote,
)
from comments.services.feed import get_comments_feed
from notifications.services import send_comment_report_notification_to_staff
from posts.models import PostUserSnapshot
from questions.models import Forecast, Question
from questions.services.forecasts import create_forecast
from projects.models import Project
from projects.permissions import ObjectPermission
from tests.unit.test_comments.factories import factory_comment, factory_key_factor
from tests.unit.test_misc.factories import factory_itn_article
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.conftest import *  # noqa
from tests.unit.test_questions.factories import (
    create_question,
    factory_group_of_questions,
)
from tests.unit.test_users.factories import factory_user


class TestPagination:
    @pytest.fixture()
    def comments(self, user2):
        post = factory_post(author=user2)

        c1 = factory_comment(author=user2, on_post=post, text_original="Comment 1")
        c2 = factory_comment(author=user2, on_post=post, text_original="Comment 2")
        c3 = factory_comment(author=user2, on_post=post, text_original="Comment 3")

        # Child comments
        # 2.1
        c2_1 = factory_comment(
            author=user2, on_post=post, parent=c2, text_original="Comment 2.1"
        )
        # 2.2
        c2_2 = factory_comment(
            author=user2, on_post=post, parent=c2, text_original="Comment 2.2"
        )
        # 2.2.1
        c2_2_1 = factory_comment(
            author=user2, on_post=post, parent=c2_2, text_original="Comment 2.2.1"
        )

        # Page 2
        c4 = factory_comment(author=user2, on_post=post, text_original="Comment 4")
        c5 = factory_comment(author=user2, on_post=post, text_original="Comment 5")
        c4_1 = factory_comment(
            author=user2, on_post=post, parent=c4, text_original="Comment 4.1"
        )
        c4_1_1 = factory_comment(
            author=user2, on_post=post, parent=c4_1, text_original="Comment 4.1.1"
        )

        return {
            "post": post,
            "c1": c1,
            "c2": c2,
            "c3": c3,
            "c2_1": c2_1,
            "c2_2": c2_2,
            "c2_2_1": c2_2_1,
            "c4": c4,
            "c5": c5,
            "c4_1": c4_1,
            "c4_1_1": c4_1_1,
        }

    def test_root_pagination(self, user2, user1_client, comments):
        response = user1_client.get(
            f"/api/comments/?limit=3&sort=created_at&use_root_comments_pagination=true"
            f"&post={comments['post'].pk}"
        )

        # Check pagination
        assert response.data["total_count"] == 10
        # Has total of 5 root comments
        assert response.data["count"] == 5

        assert {x["id"] for x in response.data["results"]} == {
            comments["c1"].pk,
            comments["c2"].pk,
            comments["c3"].pk,
            comments["c2_1"].pk,
            comments["c2_2_1"].pk,
            comments["c2_2"].pk,
        }

        response = user1_client.get(response.data["next"])
        assert response.data["total_count"] == 10
        assert response.data["count"] == 5
        assert not response.data["next"]

        assert {x["id"] for x in response.data["results"]} == {
            comments["c4"].pk,
            comments["c5"].pk,
            comments["c4_1"].pk,
            comments["c4_1_1"].pk,
        }

    def test_focus_on_comment__child(self, user2, user1_client, comments):
        response = user1_client.get(
            f"/api/comments/?limit=2&sort=created_at&use_root_comments_pagination=true"
            f"&focus_comment_id={comments['c4_1'].pk}&post={comments['post'].pk}"
        )

        # Pagination stays the same
        assert response.data["total_count"] == 10
        assert response.data["count"] == 5

        assert [x["id"] for x in response.data["results"]] == [
            # Focused comment go first
            comments["c4"].pk,
            comments["c4_1"].pk,
            comments["c4_1_1"].pk,
            # All other comments in the requested order
            comments["c1"].pk,
        ]

        # Check further pages won't include use_root_comments_pagination
        response = user1_client.get(response.data["next"])
        assert {x["id"] for x in response.data["results"]} == {
            comments["c2"].pk,
            comments["c2_1"].pk,
            comments["c2_2"].pk,
            comments["c2_2_1"].pk,
            comments["c3"].pk,
        }

        # Last Page
        response = user1_client.get(response.data["next"])
        assert {x["id"] for x in response.data["results"]} == {comments["c5"].pk}
        assert not response.data["next"]

    def test_focus_on_comment__root(self, user2, user1_client, comments):
        response = user1_client.get(
            f"/api/comments/?limit=2&sort=created_at&use_root_comments_pagination=true"
            f"&focus_comment_id={comments['c3'].pk}&post={comments['post'].pk}"
        )

        assert [x["id"] for x in response.data["results"]] == [
            # Focused comment go first
            comments["c3"].pk,
            comments["c1"].pk,
        ]

    def test_focus_on_comment__root__with_pinned_comment(
        self, user2, user1_client, comments
    ):
        c2 = comments["c2"]
        c2.is_pinned = True
        c2.save()

        # Pinned comments should appear first when post filter is defined
        response = user1_client.get(
            f"/api/comments/?limit=3&sort=-created_at&use_root_comments_pagination=true"
            f"&focus_comment_id={comments['c3'].pk}"
            f"&post={c2.on_post_id}"
        )

        assert [x["id"] for x in response.data["results"]] == [
            # Pinned comment go first
            comments["c2_2_1"].pk,
            comments["c2_2"].pk,
            comments["c2_1"].pk,
            comments["c2"].pk,
            # Focused one
            comments["c3"].pk,
            # All other ordered by -created_at
            comments["c5"].pk,
        ]

    def test_focus_thread_only__root(self, user2, user1_client, comments):
        # With focus_thread_only=true, only the focused root + its children
        # are returned so the FE can render them as a separate "linked" section.
        response = user1_client.get(
            f"/api/comments/?limit=10&sort=created_at&use_root_comments_pagination=true"
            f"&focus_comment_id={comments['c4'].pk}&focus_thread_only=true"
            f"&post={comments['post'].pk}"
        )

        assert {x["id"] for x in response.data["results"]} == {
            comments["c4"].pk,
            comments["c4_1"].pk,
            comments["c4_1_1"].pk,
        }

    def test_focus_thread_only__child(self, user2, user1_client, comments):
        # When the focused comment is a child, the response still includes
        # the root and all siblings of the focused comment.
        response = user1_client.get(
            f"/api/comments/?limit=10&sort=created_at&use_root_comments_pagination=true"
            f"&focus_comment_id={comments['c4_1'].pk}&focus_thread_only=true"
            f"&post={comments['post'].pk}"
        )

        assert {x["id"] for x in response.data["results"]} == {
            comments["c4"].pk,
            comments["c4_1"].pk,
            comments["c4_1_1"].pk,
        }


@pytest.mark.parametrize(
    "sort",
    [
        "created_at",
        "-created_at",
        "-vote_score",
        "-cmm_count",
        "-key_factor_votes_score",
    ],
)
def test_comments_list_accepts_supported_sort(sort, user1, anon_client):
    post = factory_post(author=user1)
    factory_comment(author=user1, on_post=post)

    response = anon_client.get(f"/api/comments/?post={post.pk}&sort={sort}")

    assert response.status_code == 200
    assert len(response.data["results"]) == 1


@pytest.mark.parametrize(
    "sort", ["author__email", "-author__last_login", "author__password", "nope"]
)
def test_comments_list_rejects_other_sort_fields(sort, user1, anon_client):
    post = factory_post(author=user1)
    factory_comment(author=user1, on_post=post)

    response = anon_client.get(f"/api/comments/?post={post.pk}&sort={sort}")

    assert response.status_code == 400


def test_get_comments_feed_permissions(user1, user2):
    private_post = factory_post(
        author=user2,
        default_project=factory_project(default_permission=None),
    )
    post = factory_post(author=user2)

    c1 = factory_comment(author=user2, on_post=private_post, text="Comment 1")
    c2 = factory_comment(author=user2, on_post=post, is_private=True, text="Comment 2")
    c3 = factory_comment(author=user2, on_post=post, text="Comment 3")

    factory_comment(author=user2, on_post=post, is_soft_deleted=True)

    # Without post/author filter, returns non-private non-deleted comments
    assert {c.pk for c in get_comments_feed(Comment.objects.all())} == {
        c3.pk,
    }

    # Filter by post
    assert {c.pk for c in get_comments_feed(Comment.objects.all(), post=post)} == {
        c3.pk,
    }
    assert {
        c.pk for c in get_comments_feed(Comment.objects.all(), user=user1, post=post)
    } == {
        c3.pk,
    }
    assert {
        c.pk for c in get_comments_feed(Comment.objects.all(), user=user2, post=post)
    } == {
        c3.pk,
    }
    # Private post accessible by author
    assert {
        c.pk
        for c in get_comments_feed(Comment.objects.all(), user=user2, post=private_post)
    } == {
        c1.pk,
    }
    # Private comments for user
    assert {
        c.pk
        for c in get_comments_feed(Comment.objects.all(), user=user2, is_private=True)
    } == {
        c2.pk,
    }


def test_upvote_own_comment(user1, user2, user2_client, user1_client):
    post = factory_post(author=user1)
    user1_comment = factory_comment(author=user1, on_post=post)
    url = reverse("comment-vote", kwargs={"pk": user1_comment.pk})

    response = user1_client.post(url, data={"vote": 1})
    assert response.status_code == 400

    response = user2_client.post(url, data={"vote": 1})
    assert response.status_code == 200


@pytest.mark.parametrize("owned_by_author", [True, False])
def test_bots_cannot_vote_on_comments(
    owned_by_author, user1, user2, create_client_for_user
):
    post = factory_post(author=user2)
    comment = factory_comment(author=user1, on_post=post)
    bot = factory_user(is_bot=True, bot_owner=user1 if owned_by_author else user2)

    response = create_client_for_user(bot).post(
        reverse("comment-vote", kwargs={"pk": comment.pk}), {"vote": 1}, format="json"
    )

    assert response.status_code == 400
    comment.refresh_from_db()
    assert comment.vote_score == 0


def test_toggle_cmm_rejects_author_and_their_bots(
    user1, user2, user1_client, user2_client, create_client_for_user
):
    post = factory_post(author=user2)
    comment = factory_comment(author=user1, on_post=post)
    url = reverse("comment-toggle-cmm", kwargs={"pk": comment.pk})
    own_bot = factory_user(is_bot=True, bot_owner=user1)
    other_bot = factory_user(is_bot=True, bot_owner=user2)

    for client in (user1_client, create_client_for_user(own_bot)):
        assert client.post(url, {"enabled": True}, format="json").status_code == 400

    comment.refresh_from_db()
    assert comment.cmm_count == 0

    for client in (user2_client, create_client_for_user(other_bot)):
        assert client.post(url, {"enabled": True}, format="json").status_code == 200

    comment.refresh_from_db()
    assert comment.cmm_count == 2


class TestCommentTogglePin:
    def test_project_admin_pins_public_comment(self, user1, user2, user2_client):
        project = factory_project(override_permissions={user2.id: "admin"})
        post = factory_post(author=user1, default_project=project)
        comment = factory_comment(author=user1, on_post=post, text_original="Public")

        response = user2_client.post(
            f"/api/comments/{comment.pk}/toggle-pin/", {"pin": True}, format="json"
        )

        assert response.status_code == 200
        assert response.data["text"] == "Public"
        comment.refresh_from_db()
        assert comment.is_pinned

    def test_project_admin_cannot_read_private_comment_of_another_user(
        self, user1, user2, user2_client
    ):
        project = factory_project(override_permissions={user2.id: "admin"})
        post = factory_post(author=user1, default_project=project)
        comment = factory_comment(
            author=user1, on_post=post, text_original="Private note", is_private=True
        )

        response = user2_client.post(
            f"/api/comments/{comment.pk}/toggle-pin/", {"pin": True}, format="json"
        )

        assert response.status_code == 403
        assert "Private note" not in str(response.data)
        comment.refresh_from_db()
        assert not comment.is_pinned


class TestCommentDelete:
    def test_author_can_delete_own_comment(self, user1, user1_client):
        post = factory_post(author=user1)
        comment = factory_comment(author=user1, on_post=post)

        response = user1_client.post(
            reverse("comment-delete", kwargs={"pk": comment.pk})
        )

        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.is_soft_deleted is True

    def test_non_author_cannot_delete(self, user1, user2_client):
        post = factory_post(author=user1)
        comment = factory_comment(author=user1, on_post=post)

        response = user2_client.post(
            reverse("comment-delete", kwargs={"pk": comment.pk})
        )

        assert response.status_code == 403
        comment.refresh_from_db()
        assert comment.is_soft_deleted is False

    def test_staff_can_delete_any_comment(self, user1, user_admin, user_admin_client):
        user_admin.is_staff = True
        user_admin.save(update_fields=["is_staff"])
        post = factory_post(author=user1)
        comment = factory_comment(author=user1, on_post=post)

        response = user_admin_client.post(
            reverse("comment-delete", kwargs={"pk": comment.pk})
        )

        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.is_soft_deleted is True

    def test_anonymous_cannot_delete(self, user1, anon_client):
        post = factory_post(author=user1)
        comment = factory_comment(author=user1, on_post=post)

        response = anon_client.post(
            reverse("comment-delete", kwargs={"pk": comment.pk})
        )

        assert response.status_code in (401, 403)
        comment.refresh_from_db()
        assert comment.is_soft_deleted is False


class TestCommentReport:
    @pytest.fixture()
    def comment(self, user1):
        return factory_comment(author=user1, on_post=factory_post(author=user1))

    @pytest.mark.parametrize(
        "reason,expected_label",
        [
            ("spam", "Spam"),
            ("violation", "Community guidelines violation"),
            ("ai_generated", "AI-generated content"),
        ],
    )
    def test_report_reasons(
        self, mocker, comment, user2_client, reason, expected_label
    ):
        send_email = mocker.patch(
            "notifications.services.send_notification_email_with_template"
        )

        response = user2_client.post(
            reverse("comment-report", kwargs={"pk": comment.pk}), {"reason": reason}
        )

        assert response.status_code == 204
        send_email.assert_called_once()
        params = send_email.call_args.kwargs["context"]["params"]
        assert params["reason"] == expected_label

    def test_invalid_reason(self, mocker, comment, user2_client):
        send_email = mocker.patch(
            "notifications.services.send_notification_email_with_template"
        )

        response = user2_client.post(
            reverse("comment-report", kwargs={"pk": comment.pk}),
            {"reason": "not_a_reason"},
        )

        assert response.status_code == 400
        send_email.assert_not_called()


class TestCommentCreation:
    url = reverse("comment-create")

    @pytest.fixture()
    def post(self, user1, question_binary):
        return factory_post(author=user1, question=question_binary)

    def test_hidden_post_and_parent_look_missing(self, user1, user2, user1_client):
        hidden_post = factory_post(
            author=user2,
            default_project=factory_project(
                type=Project.ProjectTypes.TOURNAMENT, default_permission=None
            ),
        )
        hidden_comment = factory_comment(author=user2, on_post=hidden_post)
        visible_post = factory_post(author=user1)

        for field, hidden_id, extra in [
            ("on_post", hidden_post.pk, {}),
            ("parent", hidden_comment.pk, {"on_post": visible_post.pk}),
        ]:
            bodies = []
            for value in (hidden_id, hidden_id + 1000):
                response = user1_client.post(
                    self.url, {"text": "hi", **extra, field: value}, format="json"
                )
                assert response.status_code == 400
                bodies.append(response.content.decode().replace(str(value), "<id>"))

            assert bodies[0] == bodies[1], field

    def test_no_text_failure(self, post, user1_client, user1, user2):
        response = user1_client.post(self.url, {"on_post": post.pk})

        assert response.status_code == 400

    def test_private(self, post, user1_client, user1, user2):
        response = user1_client.post(
            self.url,
            {"on_post": post.pk, "text": "Test comment for @user2", "is_private": True},
        )

        assert response.status_code == 201

        assert response.data["on_post"] == post.pk
        assert response.data["is_private"]
        assert response.data["text"] == "Test comment for @user2"
        assert response.data["author"]["id"] == user1.pk

    def test_with_mention(self, post, user1_client, user1, user2):
        response = user1_client.post(
            self.url, {"on_post": post.pk, "text": "Test comment for @user2"}
        )

        assert response.status_code == 201

        assert not response.data["is_private"]
        assert response.data["on_post"] == post.pk
        assert response.data["text"] == "Test comment for @user2"
        assert response.data["author"]["id"] == user1.pk
        assert response.data["mentioned_users"][0]["id"] == user2.pk

    def test_without_mention(self, post, user1_client, user1, user2):
        # Create w/o mention
        response = user1_client.post(
            self.url, {"on_post": post.pk, "text": "Test comment"}
        )

        assert response.data["text"] == "Test comment"
        assert not response.data["mentioned_users"]

    def test_with_forecast(self, user1, user1_client, post):
        create_forecast(question=post.question, user=user1, probability_yes=0.5)
        response = user1_client.post(
            self.url,
            {"on_post": post.pk, "text": "Test comment", "included_forecast": True},
        )
        assert response.data["included_forecast"]["probability_yes"] == 0.5

        # A new one
        create_forecast(question=post.question, user=user1, probability_yes=0.6)
        response = user1_client.post(
            self.url,
            {"on_post": post.pk, "text": "Test comment", "included_forecast": True},
        )
        assert response.data["included_forecast"]["probability_yes"] == 0.6

    def test_with_forecast__group_questions(
        self, user1, user2, user1_client, question_binary
    ):
        post = factory_post(
            author=user1, group_of_questions=factory_group_of_questions()
        )
        question_binary.group = post.group_of_questions
        question_binary.save()

        # Still works
        response = user1_client.post(
            self.url,
            {"on_post": post.pk, "text": "Test comment", "included_forecast": True},
        )
        assert response.status_code == 201

    def test_create_with_key_factor(self, user1_client, post, question_binary):
        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with Key Factors",
                "key_factors": [
                    {
                        "question_id": question_binary.pk,
                        "driver": {
                            "text": "Key Factor Driver",
                            "impact_direction": -1,
                        },
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201

        assert response.data["on_post"] == post.pk
        assert response.data["text"] == "Comment with Key Factors"
        kf1 = response.data["key_factors"][0]
        assert kf1["question_id"] == question_binary.pk
        assert kf1["driver"]["text"] == "Key Factor Driver"
        assert kf1["driver"]["impact_direction"] == -1

    def test_create_with_base_rate_frequency(self, user1_client, post):
        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with Frequency BaseRate",
                "key_factors": [
                    {
                        "base_rate": {
                            "type": "frequency",
                            "reference_class": "Tech startups in Silicon Valley",
                            "rate_numerator": 45,
                            "rate_denominator": 100,
                            "unit": "%",
                            "source": "SV Chamber of Commerce",
                        }
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.data["on_post"] == post.pk
        assert response.data["text"] == "Comment with Frequency BaseRate"

        kf = response.data["key_factors"][0]
        assert kf["base_rate"]["type"] == "frequency"
        assert kf["base_rate"]["reference_class"] == "Tech startups in Silicon Valley"
        assert kf["base_rate"]["rate_numerator"] == 45
        assert kf["base_rate"]["rate_denominator"] == 100
        assert kf["base_rate"]["unit"] == "%"
        assert kf["base_rate"]["source"] == "SV Chamber of Commerce"
        assert kf["driver"] is None

    def test_create_with_base_rate_trend(self, user1_client, post):
        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with Trend BaseRate",
                "key_factors": [
                    {
                        "base_rate": {
                            "type": "trend",
                            "reference_class": "Global AI chip demand",
                            "projected_value": 250.5,
                            "projected_by_year": 2025,
                            "unit": "billion USD",
                            "extrapolation": "other",
                            "based_on": "Moore's Law extrapolation",
                            "source": "Semiconductor Industry Association",
                        }
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.data["on_post"] == post.pk
        assert response.data["text"] == "Comment with Trend BaseRate"

        kf = response.data["key_factors"][0]
        assert kf["base_rate"]["type"] == "trend"
        assert kf["base_rate"]["reference_class"] == "Global AI chip demand"
        assert kf["base_rate"]["projected_value"] == 250.5
        assert kf["base_rate"]["projected_by_year"] == 2025
        assert kf["base_rate"]["unit"] == "billion USD"
        assert kf["base_rate"]["extrapolation"] == "other"
        assert kf["base_rate"]["based_on"] == "Moore's Law extrapolation"
        assert kf["base_rate"]["source"] == "Semiconductor Industry Association"
        assert kf["driver"] is None

    def test_create_with_base_rate_trend__no_comment_text(self, user1_client, post):
        """
        We should allow comment without text if it contains a BaseRate/News key factor
        """

        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "key_factors": [
                    {
                        "base_rate": {
                            "type": "trend",
                            "reference_class": "Global AI chip demand",
                            "projected_value": 250.5,
                            "projected_by_year": 2025,
                            "unit": "billion USD",
                            "extrapolation": "other",
                            "based_on": "Moore's Law extrapolation",
                            "source": "Semiconductor Industry Association",
                        }
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.data["on_post"] == post.pk
        assert not response.data["text"]

        kf = response.data["key_factors"][0]
        assert kf["base_rate"]["type"] == "trend"
        assert kf["base_rate"]["reference_class"] == "Global AI chip demand"

    def test_create_with_driver__no_comment_text__failure(self, user1_client, post):
        """
        Other Key Factor types should not allow empty text
        """

        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "key_factors": [
                    {"driver": {"text": "Key Factor Driver", "impact_direction": -1}}
                ],
            },
            format="json",
        )

        assert response.status_code == 400

    def test_create_with_mixed_key_factors(self, user1_client, post, question_binary):
        """Test creating a comment with both Driver and BaseRate key factors"""
        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with mixed Key Factors",
                "key_factors": [
                    {
                        "question_id": question_binary.pk,
                        "driver": {
                            "text": "Key Factor Driver",
                            "impact_direction": 1,
                        },
                    },
                    {
                        "base_rate": {
                            "type": "frequency",
                            "reference_class": "Historical baseline",
                            "rate_numerator": 30,
                            "rate_denominator": 100,
                            "unit": "%",
                            "source": "Historical data",
                        }
                    },
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        assert len(response.data["key_factors"]) == 2

        # Check driver key factor
        driver_kf = next(kf for kf in response.data["key_factors"] if kf["driver"])
        assert driver_kf["driver"]["text"] == "Key Factor Driver"
        assert driver_kf["driver"]["impact_direction"] == 1
        assert driver_kf["base_rate"] is None

        # Check base rate key factor
        br_kf = next(kf for kf in response.data["key_factors"] if kf["base_rate"])
        assert br_kf["base_rate"]["type"] == "frequency"
        assert br_kf["base_rate"]["reference_class"] == "Historical baseline"
        assert br_kf["driver"] is None

    def test_create_with_news_manual_fields(self, user1_client, post):
        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with News",
                "key_factors": [
                    {
                        "news": {
                            "url": "https://example.com/article",
                            "title": "Breaking News",
                            "img_url": "https://example.com/img.jpg",
                            "source": "News Agency",
                            "impact_direction": 1,
                        }
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        assert response.data["on_post"] == post.pk
        assert response.data["text"] == "Comment with News"

        kf = response.data["key_factors"][0]
        assert kf["news"]["url"] == "https://example.com/article"
        assert kf["news"]["title"] == "Breaking News"
        assert kf["news"]["img_url"] == "https://example.com/img.jpg"
        assert kf["news"]["source"] == "News Agency"
        assert kf["driver"] is None
        assert kf["base_rate"] is None

    def test_create_with_news_from_itn_article(self, user1_client, post):
        itn_article = factory_itn_article(
            title="ITN News",
            url="https://itn.example.com/article",
            media_label="Reuters",
        )

        response = user1_client.post(
            self.url,
            {
                "on_post": post.pk,
                "text": "Comment with ITN Article",
                "key_factors": [
                    {
                        "news": {
                            "itn_article_id": itn_article.id,
                            "impact_direction": 1,
                        }
                    }
                ],
            },
            format="json",
        )

        assert response.status_code == 201
        kf = response.data["key_factors"][0]
        assert kf["news"]["url"] == itn_article.url
        assert kf["news"]["title"] == itn_article.title


class TestKeyFactorVoting:
    @pytest.fixture()
    def post(self, user1):
        return factory_post(author=user1)

    def test_vote_base_rate(self, user1, post, user2_client, user1_client):
        """Test voting on a BaseRate KeyFactor"""

        comment = factory_comment(author=user1, on_post=post)
        base_rate = KeyFactorBaseRate.objects.create(
            type=KeyFactorBaseRate.BaseRateType.FREQUENCY,
            reference_class="Test",
            rate_numerator=10,
            rate_denominator=20,
            unit="%",
            source="Test Source",
        )
        kf = factory_key_factor(comment=comment, base_rate=base_rate)

        url = reverse("key-factor-vote", kwargs={"pk": kf.pk})

        # User2 votes with 5
        response = user2_client.post(url, data={"vote": 5}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 1

        # User1 votes with 5
        response = user1_client.post(url, data={"vote": 5}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 2

    def test_vote_driver(self, user1, post, user2_client, user1_client):
        comment = factory_comment(author=user1, on_post=post)
        driver = KeyFactorDriver.objects.create(text="Test Driver")
        kf = factory_key_factor(comment=comment, driver=driver)

        url = reverse("key-factor-vote", kwargs={"pk": kf.pk})

        # User2 votes with 1
        response = user2_client.post(url, data={"vote": 1}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 1

        # User1 votes with 5
        response = user1_client.post(url, data={"vote": 5}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 2

    @pytest.mark.parametrize("owned_by_author", [True, False])
    def test_bots_cannot_vote(
        self, owned_by_author, user1, user2, post, create_client_for_user
    ):
        comment = factory_comment(author=user1, on_post=post)
        kf = factory_key_factor(
            comment=comment, driver=KeyFactorDriver.objects.create(text="Driver")
        )
        bot = factory_user(is_bot=True, bot_owner=user1 if owned_by_author else user2)

        response = create_client_for_user(bot).post(
            reverse("key-factor-vote", kwargs={"pk": kf.pk}),
            data={"vote": 5},
            format="json",
        )

        assert response.status_code == 400
        assert not KeyFactorVote.objects.filter(key_factor=kf).exists()

    def test_vote_news(self, user1, post, user2_client, user1_client):
        comment = factory_comment(author=user1, on_post=post)
        kf = factory_key_factor(comment=comment, news=G(KeyFactorNews))

        url = reverse("key-factor-vote", kwargs={"pk": kf.pk})

        # User2 votes with 1
        response = user2_client.post(url, data={"vote": 1}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 1

        # User1 votes with 5
        response = user1_client.post(url, data={"vote": 5}, format="json")
        assert response.status_code == 200
        assert response.data["count"] == 2


class TestKeyFactorDeletion:
    @pytest.fixture()
    def post(self, user1):
        return factory_post(author=user1)

    def test_regular_comment(self, user1, post, user1_client):
        comment = factory_comment(
            author=user1, on_post=post, text_original="Regular Comment"
        )
        kf = factory_key_factor(comment=comment, driver=G(KeyFactorDriver))

        response = user1_client.delete(
            reverse("key-factor-delete", kwargs={"pk": kf.pk})
        )
        assert response.status_code == 204

        assert not KeyFactor.objects.filter(pk=kf.pk).exists()
        assert Comment.objects.filter(pk=comment.pk).exists()

    def test_empty_comment(self, user1, post, user1_client):
        comment = factory_comment(author=user1, on_post=post)
        kf1 = factory_key_factor(comment=comment, driver=G(KeyFactorDriver))
        kf2 = factory_key_factor(comment=comment, driver=G(KeyFactorDriver))

        response = user1_client.delete(
            reverse("key-factor-delete", kwargs={"pk": kf1.pk})
        )
        assert response.status_code == 204

        assert not KeyFactor.objects.filter(pk=kf1.pk).exists()
        # Comment exists
        assert Comment.objects.filter(pk=comment.pk).exists()

        response = user1_client.delete(
            reverse("key-factor-delete", kwargs={"pk": kf2.pk})
        )
        assert response.status_code == 204

        assert not KeyFactor.objects.filter(pk=kf2.pk).exists()
        # Last KF deleted - drop comment
        assert not Comment.objects.filter(pk=comment.pk).exists()


class TestCommentEdit:
    def test_comment_edit_include_forecast(self, user1, user1_client, question_binary):
        post = factory_post(author=user1, question=question_binary)
        question = post.question
        now = timezone.now()

        # 0. Forecast created and closed before comment creation
        t_forecast_expired_start = now - timedelta(hours=4)
        t_forecast_expired_end = now - timedelta(hours=3)
        Forecast.objects.create(
            question=question,
            author=user1,
            probability_yes=0.2,
            start_time=t_forecast_expired_start,
            end_time=t_forecast_expired_end,
        )

        # 1. Forecast active at comment creation
        t_forecast_1 = now - timedelta(hours=2)
        forecast_1 = Forecast.objects.create(
            question=question,
            author=user1,
            probability_yes=0.5,
            start_time=t_forecast_1,
            end_time=None,
        )

        # 2. Comment created later.
        t_comment = now - timedelta(hours=1)

        with freeze_time(t_comment):
            comment = factory_comment(author=user1, on_post=post)

        # Ensure timestamps are correct
        assert forecast_1.start_time == t_forecast_1
        assert comment.created_at == t_comment
        assert forecast_1.start_time < comment.created_at

        # 3. New forecast created after comment
        t_forecast_2 = now - timedelta(minutes=30)
        forecast_2 = Forecast.objects.create(
            question=question,
            author=user1,
            probability_yes=0.8,
            start_time=t_forecast_2,
            end_time=None,
        )
        forecast_1.end_time = forecast_2.start_time
        forecast_1.save()

        # 4. Edit comment to include forecast
        url = reverse("comment-edit", kwargs={"pk": comment.pk})
        response = user1_client.post(
            url, {"text": "Updated text", "include_forecast": True}
        )

        assert response.status_code == 200
        comment.refresh_from_db()

        # Should attach forecast_1 (active at creation), not forecast_2 (created later)
        assert comment.included_forecast == forecast_1

        # 5. Prevent overwrite if already set
        forecast_3 = Forecast.objects.create(
            question=question,
            author=user1,
            probability_yes=0.9,
            start_time=now,
        )
        forecast_2.end_time = forecast_3.start_time
        forecast_2.save()

        # Even if we pass include_forecast=True again, it shouldn't change
        response = user1_client.post(
            url, {"text": "Updated text 2", "include_forecast": True}
        )
        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.included_forecast == forecast_1

        # 6. Test include_forecast=False (should do nothing if already set)
        response = user1_client.post(
            url, {"text": "Updated text 3", "include_forecast": False}
        )
        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.included_forecast == forecast_1

        # 7. If we manually remove it, include_forecast=False should leave it removed.
        comment.included_forecast = None
        comment.save()

        response = user1_client.post(
            url, {"text": "Updated text 4", "include_forecast": False}
        )
        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.included_forecast is None

        # 8. Test attaching when multiple forecasts exist before creation
        t_forecast_0 = now - timedelta(hours=3)
        Forecast.objects.create(
            question=question,
            author=user1,
            probability_yes=0.1,
            start_time=t_forecast_0,
            end_time=forecast_1.start_time,
        )

        # So at t_comment, forecast_0 is closed. Forecast_1 is open.
        response = user1_client.post(
            url, {"text": "Updated text 5", "include_forecast": True}
        )
        assert response.status_code == 200
        comment.refresh_from_db()
        assert comment.included_forecast == forecast_1

    def test_comment_edit_include_forecast_closed_question(
        self, user1, user1_client, question_binary
    ):
        """When question is closed, forecast should be taken from closure time, not comment creation time."""
        post = factory_post(author=user1, question=question_binary)
        question = post.question
        now = timezone.now()

        # Timeline:
        t_forecast = now - timedelta(hours=3)
        t_close = now - timedelta(hours=2)

        # Create forecast before question closure
        with freeze_time(t_forecast):
            forecast = create_forecast(
                question=question,
                user=user1,
                probability_yes=0.6,
            )

        # Forecast end_time is after closure (still active at closure)
        forecast.end_time = now - timedelta(hours=1)
        forecast.save()

        # Close the question
        question.actual_close_time = t_close
        question.save()

        # Create comment after closure
        comment = factory_comment(author=user1, on_post=post)

        # Edit comment to include forecast
        url = reverse("comment-edit", kwargs={"pk": comment.pk})
        response = user1_client.post(
            url, {"text": "Comment with forecast", "include_forecast": True}
        )

        assert response.status_code == 200
        comment.refresh_from_db()
        # Should attach forecast active at closure time
        assert comment.included_forecast == forecast


class TestUnreadThreadPrioritization:
    """Test that threads with unread comments are prioritized on the first page
    and that ordering remains consistent across paginated requests even after
    markPostAsRead updates the snapshot."""

    @pytest.fixture()
    def setup(self, user1, user2):
        post = factory_post(author=user1)
        now = timezone.now()
        viewed_at = now - timedelta(hours=1)

        # Create 3 old root comments (before viewed_at) — all "read"
        old_roots = []
        for i in range(3):
            with freeze_time(now - timedelta(hours=3, minutes=i)):
                c = factory_comment(author=user2, on_post=post, text=f"old_root_{i}")
                old_roots.append(c)

        # Create 2 old root comments that have NEW replies (after viewed_at)
        roots_with_new_replies = []
        for i in range(2):
            with freeze_time(now - timedelta(hours=3, minutes=10 + i)):
                root = factory_comment(
                    author=user2, on_post=post, text=f"root_with_reply_{i}"
                )
            with freeze_time(now - timedelta(minutes=30 - i)):
                factory_comment(
                    author=user2,
                    on_post=post,
                    parent=root,
                    text=f"new_reply_{i}",
                )
            roots_with_new_replies.append(root)

        # Create 3 new root comments (after viewed_at) — all "unread"
        new_roots = []
        for i in range(3):
            with freeze_time(now - timedelta(minutes=20 - i)):
                c = factory_comment(author=user2, on_post=post, text=f"new_root_{i}")
                new_roots.append(c)

        return {
            "post": post,
            "viewed_at": viewed_at,
            "old_roots": old_roots,
            "roots_with_new_replies": roots_with_new_replies,
            "new_roots": new_roots,
        }

    def test_unread_threads_first_across_pages(self, user1_client, setup, user1):
        """With 8 root comments (5 unread threads, 3 read), page size 3:
        - Page 1 should contain 3 unread threads
        - Page 2 should contain 2 unread + 1 read thread
        - Page 3 should contain remaining 2 read threads
        Even after markPostAsRead fires between page 1 and page 2,
        the ordering should stay consistent because last_viewed_at is
        passed as a query param."""
        post = setup["post"]
        viewed_at = setup["viewed_at"]
        old_roots = setup["old_roots"]
        roots_with_new_replies = setup["roots_with_new_replies"]
        new_roots = setup["new_roots"]

        unread_root_ids = {c.pk for c in new_roots} | {
            c.pk for c in roots_with_new_replies
        }
        read_root_ids = {c.pk for c in old_roots}

        params = urlencode(
            {
                "post": post.pk,
                "limit": 3,
                "sort": "-created_at",
                "use_root_comments_pagination": "true",
                "last_viewed_at": viewed_at.isoformat(),
            }
        )

        # Page 1: all 3 root comments should be from unread threads
        response = user1_client.get(f"/api/comments/?{params}")
        assert response.status_code == 200
        page1_root_ids = {
            r["id"] for r in response.data["results"] if r["parent_id"] is None
        }
        assert page1_root_ids.issubset(unread_root_ids)
        assert len(page1_root_ids) == 3

        # Simulate markPostAsRead (updates snapshot to now)
        PostUserSnapshot.update_viewed_at(post, user1)

        # Page 2: uses same last_viewed_at, so ordering is stable
        response = user1_client.get(response.data["next"])
        assert response.status_code == 200
        page2_root_ids = {
            r["id"] for r in response.data["results"] if r["parent_id"] is None
        }
        # Should have remaining 2 unread + 1 read
        assert (page2_root_ids & unread_root_ids) == unread_root_ids - page1_root_ids
        assert len(page2_root_ids & read_root_ids) >= 1

        # Page 3: remaining read threads
        response = user1_client.get(response.data["next"])
        assert response.status_code == 200
        page3_root_ids = {
            r["id"] for r in response.data["results"] if r["parent_id"] is None
        }
        assert page3_root_ids.issubset(read_root_ids)

        # All roots accounted for, no duplicates
        all_paged = page1_root_ids | page2_root_ids | page3_root_ids
        assert all_paged == unread_root_ids | read_root_ids


class TestPublishProjectBotComments:
    @pytest.fixture
    def staff_client(self, create_client_for_user):
        return create_client_for_user(factory_user(username="staff", is_staff=True))

    def make_post(self, project: Project, cp_reveal_time):
        question = create_question(
            question_type=Question.QuestionType.BINARY, cp_reveal_time=cp_reveal_time
        )
        return factory_post(question=question, default_project=project)

    def test_publishes_bot_private_comments_with_revealed_cp(
        self, transactional_db, staff_client, user1, await_queue
    ):
        project = factory_project(type=Project.ProjectTypes.QUESTION_SERIES)
        other_project = factory_project(type=Project.ProjectTypes.QUESTION_SERIES)
        bot = factory_user(username="bot", is_bot=True)
        past = timezone.now() - timedelta(days=1)
        future = timezone.now() + timedelta(days=1)
        revealed_post = self.make_post(project, past)

        bot_comment = factory_comment(
            author=bot, on_post=revealed_post, is_private=True
        )
        human_comment = factory_comment(
            author=user1, on_post=revealed_post, is_private=True
        )
        unrevealed_comment = factory_comment(
            author=bot, on_post=self.make_post(project, future), is_private=True
        )
        other_project_comment = factory_comment(
            author=bot, on_post=self.make_post(other_project, past), is_private=True
        )

        response = staff_client.post(
            reverse(
                "comment-publish-project-bot-comments",
                kwargs={"project_id": project.id},
            )
        )

        assert response.status_code == 202
        assert response.data == {"published_count": 1}

        await_queue()

        revealed_post.refresh_from_db()
        assert revealed_post.comment_count == 1
        for comment in (
            bot_comment,
            human_comment,
            unrevealed_comment,
            other_project_comment,
        ):
            comment.refresh_from_db()
        assert not bot_comment.is_private
        assert human_comment.is_private
        assert unrevealed_comment.is_private
        assert other_project_comment.is_private

    def test_requires_staff(self, user1_client):
        project = factory_project(type=Project.ProjectTypes.QUESTION_SERIES)

        response = user1_client.post(
            reverse(
                "comment-publish-project-bot-comments",
                kwargs={"project_id": project.id},
            )
        )

        assert response.status_code == 403


class TestCommentActionsRespectCommentVisibility:
    """
    Votes, changed-my-mind, reports and key-factor actions follow the comment's
    own visibility: a private comment is visible to its author only.
    """

    @pytest.fixture()
    def post(self, user1):
        return factory_post(author=user1)

    @pytest.fixture()
    def send_email(self, mocker):
        return mocker.patch(
            "notifications.services.send_notification_email_with_template"
        )

    actions = {
        "comment-vote": {"vote": 1},
        "comment-toggle-cmm": {"enabled": True},
        "comment-report": {"reason": "spam"},
        "key-factor-vote": {"vote": 1},
        "key-factor-report": {"reason": "spam"},
    }

    def _act(self, client, action: str, comment: Comment):
        if action in ("key-factor-vote", "key-factor-report"):
            target = factory_key_factor(
                comment=comment, driver=KeyFactorDriver.objects.create(text="Driver")
            )
        else:
            target = comment

        return client.post(
            reverse(action, kwargs={"pk": target.pk}),
            self.actions[action],
            format="json",
        )

    @pytest.mark.parametrize("action", actions)
    def test_rejects_inaccessible_post(self, action, user1, user2_client, send_email):
        post = factory_post(
            author=user1, default_project=factory_project(default_permission=None)
        )
        comment = factory_comment(author=user1, on_post=post, is_private=False)

        response = self._act(user2_client, action, comment)

        assert response.status_code == 403
        send_email.assert_not_called()

    def test_comment_author_loses_access_with_project_membership(
        self, user1, user2, user2_client
    ):
        project = factory_project(
            default_permission=None,
            override_permissions={user2.id: ObjectPermission.FORECASTER},
        )
        post = factory_post(author=user1, default_project=project)
        comment = factory_comment(author=user2, on_post=post, is_private=True)
        project.override_permissions.remove(user2)

        response = self._act(user2_client, "key-factor-vote", comment)

        assert response.status_code == 403
        assert not KeyFactorVote.objects.filter(key_factor__comment=comment).exists()

    @pytest.mark.parametrize("action", actions)
    def test_rejects_other_users_private_comment(
        self, action, user1, post, user2_client, send_email
    ):
        comment = factory_comment(
            author=user1, on_post=post, text_original="Private note", is_private=True
        )

        response = self._act(user2_client, action, comment)

        assert response.status_code == 403
        assert "Private note" not in str(response.data)
        comment.refresh_from_db()
        assert comment.vote_score == 0
        assert comment.cmm_count == 0
        assert not KeyFactorVote.objects.filter(key_factor__comment=comment).exists()
        send_email.assert_not_called()

    @pytest.mark.parametrize("action", actions)
    def test_rejects_deleted_comment(
        self, action, user1, post, user2_client, send_email
    ):
        comment = factory_comment(
            author=user1, on_post=post, text_original="Deleted", is_soft_deleted=True
        )

        response = self._act(user2_client, action, comment)

        assert response.status_code == 403
        send_email.assert_not_called()

    @pytest.mark.parametrize("action", actions)
    def test_allows_public_comment(self, action, user1, post, user2_client, send_email):
        comment = factory_comment(author=user1, on_post=post, text_original="Public")

        response = self._act(user2_client, action, comment)

        assert response.status_code in (200, 204)

    def test_author_can_vote_on_key_factor_of_own_private_comment(
        self, user1, post, user1_client
    ):
        comment = factory_comment(author=user1, on_post=post, is_private=True)

        response = self._act(user1_client, "key-factor-vote", comment)

        assert response.status_code == 200

    def test_cannot_reply_to_other_users_private_comment(
        self, user1, user2, post, user1_client, user2_client
    ):
        comment = factory_comment(author=user1, on_post=post, is_private=True)
        url = reverse("comment-create")
        data = {"on_post": post.pk, "parent": comment.pk, "text": "Reply"}

        response = user2_client.post(url, data, format="json")
        assert response.status_code == 400
        assert not Comment.objects.filter(parent=comment).exists()

        response = user1_client.post(url, data, format="json")
        assert response.status_code == 201

    @pytest.mark.parametrize("is_private", [False, True])
    def test_cannot_reply_to_deleted_comment(
        self, is_private, user1, user2, post, user2_client
    ):
        parent = factory_comment(
            author=user2 if is_private else user1,
            on_post=post,
            is_private=is_private,
            is_soft_deleted=True,
        )
        response = user2_client.post(
            reverse("comment-create"),
            {"on_post": post.pk, "parent": parent.pk, "text": "Reply"},
            format="json",
        )

        assert response.status_code == 400
        assert "parent" in response.data
        assert not Comment.objects.filter(parent=parent).exists()

    def test_rejects_too_long_text(self, user1, post, user1_client):
        comment = factory_comment(author=user1, on_post=post)
        data = {"on_post": post.pk, "text": "a" * (COMMENT_TEXT_MAX_LENGTH + 1)}

        for url in (
            reverse("comment-create"),
            reverse("comment-edit", kwargs={"pk": comment.pk}),
        ):
            assert user1_client.post(url, data, format="json").status_code == 400

    def test_report_email_leaves_out_private_and_deleted_text(
        self, user1, user2, post, send_email
    ):
        for kwargs in ({"is_private": True}, {"is_soft_deleted": True}):
            send_email.reset_mock()
            comment = factory_comment(
                author=user1, on_post=post, text_original="Secret words", **kwargs
            )

            send_comment_report_notification_to_staff(comment, "spam", user2)

            subject = send_email.call_args.args[1]
            params = send_email.call_args.kwargs["context"]["params"]
            assert "Secret" not in subject
            assert "Secret" not in params["preview_text"]

    def test_feed_search_skips_deleted_comments(self, user1, post):
        visible = factory_comment(author=user1, on_post=post, text_original="Kiwi")
        factory_comment(
            author=user1, on_post=post, text_original="Kiwi", is_soft_deleted=True
        )

        results = get_comments_feed(
            Comment.objects.all(), user=user1, search="kiwi", include_deleted=True
        )

        assert [c.pk for c in results] == [visible.pk]
