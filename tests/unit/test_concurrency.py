from collections.abc import Callable
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from comments.models import KeyFactor, KeyFactorDriver, KeyFactorVote
from comments.services.common import perform_create_comment
from comments.services.key_factors.common import create_key_factors, key_factor_vote
from posts.models import Post, PostUserSnapshot
from posts.services.common import (
    approve_post,
    post_make_draft,
    reject_post,
    send_back_to_review,
    soft_delete_post,
    submit_for_review_post,
)
from questions.services.forecasts import create_forecast_bulk
from tests.unit.test_comments.factories import factory_comment, factory_key_factor
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.test_forecast_lock import (
    create_open_question,
    run_overlapping,
    run_paused,
)
from tests.unit.test_users.factories import factory_user


def get_validation_error(action: Callable) -> ValidationError | None:
    try:
        action()
    except ValidationError as e:
        return e


def approve(post: Post):
    now = timezone.now()
    approve_post(
        post,
        published_at=now,
        open_time=now,
        cp_reveal_time=now,
        scheduled_close_time=now + timedelta(days=1),
        scheduled_resolve_time=now + timedelta(days=1),
    )


def driver(text: str) -> dict:
    return {"driver": {"text": text, "impact_direction": 1}}


@pytest.mark.django_db(transaction=True)
class TestOverlappingRequests:
    def test_key_factor_limit_per_comment(self):
        comment = factory_comment(on_post=factory_post())

        error = run_overlapping(
            lambda: create_key_factors(comment, [driver(f"a{i}") for i in range(4)]),
            lambda: get_validation_error(
                lambda: create_key_factors(comment, [driver(f"b{i}") for i in range(4)])
            ),
        )

        assert isinstance(error, ValidationError)
        assert comment.key_factors.count() == 4

    def test_key_factor_limit_per_post(self):
        author = factory_user()
        post = factory_post()
        comment_1 = factory_comment(author=author, on_post=post)
        comment_2 = factory_comment(author=author, on_post=post)

        error = run_overlapping(
            lambda: create_key_factors(comment_1, [driver(f"a{i}") for i in range(4)]),
            lambda: get_validation_error(
                lambda: create_key_factors(
                    comment_2, [driver(f"b{i}") for i in range(4)]
                )
            ),
        )

        assert isinstance(error, ValidationError)
        assert comment_1.key_factors.count() + comment_2.key_factors.count() == 4

    def test_comment_with_key_factors_during_forecast(self):
        author = factory_user()
        question = create_open_question()
        post = factory_post(author=author, question=question)
        PostUserSnapshot.update_viewed_at(post, author)

        run_paused(
            "comments.services.common.create_key_factors",
            lambda: perform_create_comment(
                author, post, text="Comment", key_factors=[driver("a")]
            ),
            lambda: create_forecast_bulk(
                user=author, forecasts=[{"question": question, "probability_yes": 0.5}]
            ),
        )

        assert KeyFactor.objects.for_posts([post]).count() == 1
        assert question.user_forecasts.filter(author=author).count() == 1

    @pytest.mark.parametrize("same_key_factor", [True, False])
    def test_key_factor_votes_are_all_counted(self, same_key_factor):
        comment = factory_comment(on_post=factory_post())
        kf_1, kf_2 = [
            factory_key_factor(
                comment=comment, driver=KeyFactorDriver.objects.create(text=text)
            )
            for text in ("1", "2")
        ]
        user_1, user_2 = factory_user(), factory_user()
        vote = {"vote": 5, "vote_type": KeyFactorVote.VoteType.STRENGTH}

        run_overlapping(
            lambda: key_factor_vote(kf_1, user_1, **vote),
            lambda: key_factor_vote(kf_1 if same_key_factor else kf_2, user_2, **vote),
        )

        kf_1.refresh_from_db()
        comment.refresh_from_db()
        # Missing votes count as 2 until there are three: (5 + 5 + 2) / 3
        assert kf_1.votes_score == pytest.approx(4 if same_key_factor else 3)
        assert comment.key_factor_votes_score == (5 if same_key_factor else 10)

    def test_approve_during_delete(self):
        post = factory_post(curation_status=Post.CurationStatus.PENDING)
        stale_post = Post.objects.get(pk=post.pk)

        error = run_overlapping(
            lambda: soft_delete_post(post),
            lambda: get_validation_error(lambda: approve(stale_post)),
        )

        assert isinstance(error, ValidationError)
        post.refresh_from_db()
        assert post.curation_status == Post.CurationStatus.DELETED


@pytest.mark.parametrize(
    "status,action",
    [
        (Post.CurationStatus.PENDING, approve),
        (Post.CurationStatus.PENDING, reject_post),
        (Post.CurationStatus.PENDING, post_make_draft),
        (Post.CurationStatus.DRAFT, submit_for_review_post),
        (Post.CurationStatus.APPROVED, send_back_to_review),
    ],
)
def test_moderation_rejects_stale_status(status, action):
    post = factory_post(curation_status=status)
    stale_post = Post.objects.get(pk=post.pk)
    soft_delete_post(post)

    with pytest.raises(ValidationError):
        action(stale_post)

    post.refresh_from_db()
    assert post.curation_status == Post.CurationStatus.DELETED
