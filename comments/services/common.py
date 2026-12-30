import datetime
from collections import defaultdict
import logging
import re

from django.db import IntegrityError, transaction
from django.db.models import (
    F,
    Sum,
    Count,
    Max,
    OuterRef,
    Subquery,
    IntegerField,
    Avg,
    FloatField,
    QuerySet,
    Q,
)
from django.db.models.functions import Coalesce, Abs
from django.utils import timezone
from rest_framework.exceptions import ValidationError, PermissionDenied

from comments.models import (
    ChangedMyMindEntry,
    Comment,
    CommentsOfTheWeekEntry,
    CommentVersion,
    CommentVote,
    KeyFactor,
    KeyFactorVote,
)
from comments.services.key_factors.common import (
    create_key_factors,
    lock_key_factor_author,
)
from comments.services.spam_detection import check_and_handle_comment_spam
from comments.services.text_archive import ORIGINAL_TEXT
from posts.models import Post, PostUserSnapshot
from posts.services.common import get_post_permission_for_user
from projects.models import Project
from projects.permissions import ObjectPermission
from questions.models import Forecast
from users.models import User
from utils.credential_detection import find_credential_providers
from ..tasks import run_on_post_comment_create

logger = logging.getLogger(__name__)

spam_error = ValidationError(
    detail="This comment seems to be spam. Please contact "
    "support@metaculus.com if you believe this was a mistake.",
    code="SPAM_DETECTED",
)


FORECASTING_TOOLS_LLMS_LINE = re.compile(r"\*LLMs\*:[^\n]*")
FORECASTING_TOOLS_FIXED_VERSION = "0.3.2"
FORECASTING_TOOLS_FIX_URL = "https://github.com/Metaculus/forecasting-tools/pull/353"


def is_credential_in_forecasting_tools_llms_line(text: str) -> bool:
    return any(
        find_credential_providers(line)
        for line in FORECASTING_TOOLS_LLMS_LINE.findall(text)
    )


def reject_text_with_credentials(user: User, text: str | None) -> None:
    text = text or ""
    providers = find_credential_providers(text)
    if not providers:
        return

    provider_names = ", ".join(providers)
    from_forecasting_tools = is_credential_in_forecasting_tools_llms_line(text)
    logger.warning(
        "Rejected comment text from user %s containing a %s credential "
        "(forecasting-tools *LLMs* line: %s)",
        user.id,
        provider_names,
        from_forecasting_tools,
    )

    detail = (
        f"This comment appears to contain an API key ({provider_names}). "
        "Remove it and post again. If the key was shared anywhere, rotate it."
    )
    if from_forecasting_tools:
        detail += (
            " The key is in the forecasting-tools '*LLMs*:' line, which older "
            "versions filled with your LLM settings. Update forecasting-tools to "
            f"{FORECASTING_TOOLS_FIXED_VERSION} or later, where this was patched: "
            f"{FORECASTING_TOOLS_FIX_URL}"
        )

    raise ValidationError(detail=detail, code="CREDENTIAL_DETECTED")


def get_comment_permission_for_user(
    comment: Comment, user: User = None
) -> ObjectPermission | None:
    """Resolve comment permissions within the user's access to the post."""

    permissions = None
    if comment.on_post:
        permissions = get_post_permission_for_user(comment.on_post, user=user)
        # Comment ownership must not restore access to a post the author lost.
        if not ObjectPermission.can_view(permissions):
            return None

    if comment.on_project:
        permissions = (
            Project.objects.filter(pk=comment.on_project.pk)
            .annotate_user_permission(user=user)[0]
            .user_permission
        )
    if (
        permissions == ObjectPermission.CREATOR
        or permissions == ObjectPermission.FORECASTER
    ):
        permissions = ObjectPermission.VIEWER

    if user and user.id == comment.author_id:
        permissions = ObjectPermission.CREATOR
    if comment.is_private and permissions != ObjectPermission.CREATOR:
        permissions = None

    return permissions


def check_can_act_on_comment(comment: Comment, user: User):
    """
    Votes, reports and changed-my-mind act on the comment itself, so they need
    the comment's own visibility, not just the post's: a private comment is
    visible to its author only.
    """

    permission = get_comment_permission_for_user(comment, user=user)
    ObjectPermission.can_view(permission, raise_exception=True)

    if comment.is_soft_deleted:
        raise PermissionDenied("This comment has been deleted.")


def check_can_vote_on_comment(comment: Comment, user: User):
    """
    Comment votes feed comment scores, Top Comments and Comments medals.
    Bots are free extra accounts, so they don't vote (the UI hides the voter
    for them too).
    """

    if comment.author_id == user.id:
        raise ValidationError("You can not vote your own comment.")

    if user.is_bot:
        raise ValidationError("Bots can not vote on comments.")


def check_can_vote_on_key_factor(user: User):
    """
    Key factor votes feed Top Comments and the key factor order on the question
    page. Authors may vote on their own key factors, but bots don't vote, the
    same as on comments (the UI hides the voters for them too).
    """

    if user.is_bot:
        raise ValidationError("Bots can not vote on key factors.")


def check_can_toggle_cmm(comment: Comment, user: User):
    if comment.author_id == user.id or (
        user.is_bot and user.bot_owner_id == comment.author_id
    ):
        raise ValidationError(
            "You can not mark your own comment as changing your mind."
        )


def create_comment(
    user: User,
    on_post: Post = None,
    parent: Comment = None,
    included_forecast: Forecast = None,
    is_private: bool = False,
    text: str = None,
) -> Comment:
    reject_text_with_credentials(user, text)

    on_post = parent.on_post if parent else on_post
    root = parent.root or parent if parent else None

    # Inherit root comment privacy
    if root:
        is_private = root.is_private

    if not is_private and not user.allow_public_comments:
        raise PermissionDenied(
            "This account is not allowed to post public comments. "
            "Use is_private=true to post a private comment."
        )

    with transaction.atomic():
        obj = Comment(
            author=user,
            parent=parent,
            is_soft_deleted=False,
            text=text,
            on_post=on_post,
            included_forecast=included_forecast,
            is_private=is_private,
        )

        # Save project and validate
        obj.full_clean()
        obj.save()

    should_soft_delete = check_and_handle_comment_spam(user, obj)

    if not should_soft_delete:
        # Update comments read cache counter
        PostUserSnapshot.update_viewed_at(on_post, user)
    else:
        obj.is_soft_deleted = True
        obj.save(update_fields=["is_soft_deleted"])
        raise spam_error

    # Send related notifications and update counters
    # Only if comment is public
    if on_post and not obj.is_private:
        on_post.update_comment_count()
        run_on_post_comment_create.send(obj.id)

    # Handle translations
    trigger_update_comment_translations(obj)

    return obj


def perform_create_comment(
    user: User,
    on_post: Post,
    parent: Comment | None = None,
    text: str | None = None,
    is_private: bool = False,
    included_forecast: bool = False,
    key_factors: list[dict] | None = None,
) -> Comment:
    """
    Create a comment (optionally with key factors), including the permission
    check and the included_forecast lookup. Shared by the comment-create
    endpoint and the create_comment gated action, so both apply the same rules.

    included_forecast is a flag here (as sent by the client); it is resolved to
    the user's latest forecast before reaching create_comment.
    """
    permission = get_post_permission_for_user(
        parent.on_post if parent else on_post, user=user
    )
    ObjectPermission.can_comment(permission, raise_exception=True)

    forecast = (
        (
            on_post.question.user_forecasts.filter(author_id=user.id)
            .order_by("-start_time")
            .first()
        )
        if included_forecast and on_post.question_id
        else None
    )

    with transaction.atomic():
        if key_factors:
            lock_key_factor_author(user)

        new_comment = create_comment(
            user=user,
            on_post=on_post,
            parent=parent,
            text=text,
            is_private=is_private,
            included_forecast=forecast,
        )

        if key_factors:
            create_key_factors(new_comment, key_factors)

    return new_comment


def update_comment(
    comment: Comment, text: str = None, included_forecast: Forecast = None
):
    with transaction.atomic():
        comment = Comment.objects.select_for_update().get(pk=comment.pk)

        if comment.is_text_archived:
            # Only a stub of the text remains in the db, so we can neither version
            # it nor let it be overwritten
            logger.info(
                f"Attempt to update archived comment {comment.id} by "
                f"user {comment.author_id}"
            )
            raise ValidationError(
                "This comment's text has been archived and can no longer be edited."
            )

        reject_text_with_credentials(comment.author, text)

        previous_text = (
            Comment.objects.rewrite(False)
            .values_list(ORIGINAL_TEXT, flat=True)
            .get(pk=comment.pk)
        )
        version = CommentVersion.objects.create(
            comment=comment,
            author=comment.author,
            text=previous_text,
        )

        comment.edit_history.append(version.id)
        comment.text = text
        comment.text_edited_at = timezone.now()

        if included_forecast:
            comment.included_forecast = included_forecast

        should_soft_delete = check_and_handle_comment_spam(comment.author, comment)

        comment.save(
            update_fields=[
                "text",
                "edit_history",
                "text_edited_at",
                "is_soft_deleted",
                "included_forecast",
            ]
        )

        if should_soft_delete:
            soft_delete_comment(comment)

        # Setting `comment.text` only wrote the active language's column, so the other
        # localized columns are refreshed even for comments that are never translated
        comment.update_and_maybe_translate(
            should_translate_if_dirty=should_translate_comment(comment)
        )

    if should_soft_delete:
        raise spam_error


def should_translate_comment(comment: Comment) -> bool:
    on_post = comment.on_post
    author = comment.author

    # Don't translate comments that are too long
    comment_too_long = len(comment.text) > 10000

    on_private_post = on_post.is_private()
    return (
        not author.is_bot
        and not on_private_post
        and not comment_too_long
        and not comment.is_private
        and comment.is_automatically_translated
    )


def trigger_update_comment_translations(comment: Comment):
    if should_translate_comment(comment):
        comment.update_and_maybe_translate()


def pin_comment(comment: Comment):
    if comment.root_id:
        raise ValidationError("Cannot pin child comment")

    comment.is_pinned = True
    comment.save(update_fields=["is_pinned"])

    return comment


def unpin_comment(comment: Comment):
    comment.is_pinned = False
    comment.save(update_fields=["is_pinned"])

    return comment


@transaction.atomic
def soft_delete_comment(comment: Comment):
    if comment.is_soft_deleted:
        return

    post = comment.on_post

    comment.is_soft_deleted = True
    comment.save(update_fields=["is_soft_deleted"])

    post.update_comment_count()

    if not comment.is_private:
        # Decrement counter during comment deletion
        post.snapshots.filter(viewed_at__gte=comment.created_at).update(
            comments_count=F("comments_count") - 1
        )


def compute_comment_score(
    comment_votes: int,
    change_my_minds: int,
    key_factor_votes_score: int,
    maximum_comment_votes: int,
    maximum_cmms: int,
    maximum_key_factor_score: int,
):
    handicap = 3  # downweight scores that have a maximum << 3
    normalised_comment_votes = (comment_votes + handicap) / (
        maximum_comment_votes + handicap
    )
    normalised_cmms = (change_my_minds + handicap) / (maximum_cmms + handicap)
    normalised_kf_votes = (key_factor_votes_score + handicap) / (
        maximum_key_factor_score + handicap
    )

    cv_weight = 1
    cmm_weight = 1
    kfv_weight = 0.5
    kfv_exponent = 0.5

    # additive score rewards doing well in any
    # exponent flattens: first vote counts more than last
    add_score = cv_weight * normalised_comment_votes
    add_score += cmm_weight * normalised_cmms
    add_score += kfv_weight * normalised_kf_votes**kfv_exponent
    add_score /= cv_weight + cmm_weight + kfv_weight

    # multiplicative scores rewards doing well in all three
    mult_score = normalised_comment_votes**cv_weight
    mult_score *= normalised_cmms**cmm_weight
    mult_score *= normalised_kf_votes**kfv_weight
    mult_score = mult_score ** (1 / (cv_weight + cmm_weight + kfv_weight))

    score = 0.5 * add_score + 0.5 * mult_score
    return score


def vote_comment(comment: Comment, user: User, direction: int | None) -> int:
    try:
        with transaction.atomic():
            CommentVote.objects.filter(user=user, comment=comment).delete()

            if direction:
                CommentVote.objects.create(
                    user=user, comment=comment, direction=direction
                )
    except IntegrityError:
        pass

    return comment.update_vote_score()


def toggle_cmm(comment: Comment, user: User, enabled: bool) -> bool | None:
    """Returns True if created, False if deleted, None if no-op."""
    try:
        with transaction.atomic():
            cmm = ChangedMyMindEntry.objects.filter(user=user, comment=comment)

            if not enabled and cmm.exists():
                cmm.delete()
                comment.update_cmm_count()
                return False

            if enabled and not cmm.exists():
                ChangedMyMindEntry.objects.create(user=user, comment=comment)
                comment.update_cmm_count()
                return True
    except IntegrityError:
        pass


def set_comment_excluded_from_week_top(comment: Comment, excluded: bool = True):
    entry = comment.comments_of_the_week_entry
    if entry:
        entry.excluded = excluded
        entry.save(update_fields=["excluded"])


def update_top_comments_of_week(week_start_date: datetime.date):
    week_start_datetime = timezone.make_aware(
        datetime.datetime.combine(week_start_date, datetime.time.min)
    )
    week_end_datetime = week_start_datetime + datetime.timedelta(days=7)
    weeks_comments = Comment.objects.filter(
        created_at__gte=week_start_datetime,
        created_at__lt=week_end_datetime,
        on_post__isnull=False,
        on_post__default_project__visibility=Project.Visibility.NORMAL,
        # Visibility is independent of access, so private projects are excluded too
        on_post__default_project__default_permission__isnull=False,
        on_post__curation_status=Post.CurationStatus.APPROVED,
        is_private=False,
        is_soft_deleted=False,
    ).exclude(author__is_staff=True)

    comments_of_week = weeks_comments.annotate(
        annotated_vote_score=Coalesce(
            Subquery(
                CommentVote.objects.filter(
                    comment=OuterRef("pk"),
                    created_at__gte=F("comment__created_at"),
                    created_at__lt=F("comment__created_at")
                    + datetime.timedelta(days=7),
                )
                .values("comment")
                .annotate(total=Sum("direction"))
                .values("total")[:1],
                output_field=IntegerField(),
            ),
            0,
            output_field=IntegerField(),
        ),
        changed_my_mind_count=Coalesce(
            Subquery(
                ChangedMyMindEntry.objects.filter(
                    comment=OuterRef("pk"),
                    created_at__gte=F("comment__created_at"),
                    created_at__lt=F("comment__created_at")
                    + datetime.timedelta(days=7),
                )
                .values("comment")
                .annotate(total=Count("id"))
                .values("total")[:1],
                output_field=IntegerField(),
            ),
            0,
            output_field=IntegerField(),
        ),
        annotated_key_factor_votes_score=Coalesce(
            Subquery(
                KeyFactor.objects.filter(comment=OuterRef("pk"))
                .annotate(
                    avg_score=Coalesce(
                        Subquery(
                            KeyFactorVote.objects.filter(
                                key_factor=OuterRef("pk"),
                                created_at__gte=F("key_factor__comment__created_at"),
                                created_at__lt=F("key_factor__comment__created_at")
                                + datetime.timedelta(days=7),
                            )
                            .exclude(user_id=OuterRef("comment__author_id"))
                            .values("key_factor")
                            .annotate(avg=Avg(Abs("score")))
                            .values("avg")[:1],
                            output_field=FloatField(),
                        ),
                        0.0,
                        output_field=FloatField(),
                    )
                )
                .values("comment")
                .annotate(total=Sum("avg_score"))
                .values("total")[:1],
                output_field=FloatField(),
            ),
            0.0,
            output_field=FloatField(),
        ),
    )

    stats = comments_of_week.aggregate(
        count=Count("id"),
        max_vote_score=Max("annotated_vote_score"),
        max_changed_my_mind_count=Max("changed_my_mind_count"),
        max_key_factor_votes_score=Max("annotated_key_factor_votes_score"),
    )

    maximum_comment_votes = stats["max_vote_score"]
    maximum_cmms = stats["max_changed_my_mind_count"]
    maximum_key_factor_score = stats["max_key_factor_votes_score"]

    top_comments_of_week: list[CommentsOfTheWeekEntry] = []
    for row in comments_of_week.values(
        "id",
        "annotated_vote_score",
        "changed_my_mind_count",
        "annotated_key_factor_votes_score",
    ):
        comment_score = compute_comment_score(
            comment_votes=max(0, row["annotated_vote_score"]),
            change_my_minds=row["changed_my_mind_count"],
            key_factor_votes_score=row["annotated_key_factor_votes_score"],
            maximum_comment_votes=maximum_comment_votes,
            maximum_cmms=maximum_cmms,
            maximum_key_factor_score=maximum_key_factor_score,
        )

        top_comments_of_week.append(
            CommentsOfTheWeekEntry(
                comment_id=row["id"],
                score=comment_score,
                created_at=timezone.now(),
                week_start_date=week_start_date,
                # Store snapshot of comment counters
                # for the moment of week entry creation
                votes_score=row["annotated_vote_score"],
                changed_my_mind_count=row["changed_my_mind_count"],
                key_factor_votes_score=row["annotated_key_factor_votes_score"],
            )
        )

    top_comments_of_week.sort(key=lambda x: x.score, reverse=True)

    # we need at most 18, out of which admins can exclude some if they want.
    # the non-admin users will always get the top 6 which are not excluded.
    top_18 = top_comments_of_week[:18]

    # Bulk create or update entries
    created_entries = CommentsOfTheWeekEntry.objects.bulk_create(
        top_18,
        update_conflicts=True,
        unique_fields=["comment_id"],
        update_fields=[
            "score",
            "created_at",
            "week_start_date",
            "votes_score",
            "changed_my_mind_count",
            "key_factor_votes_score",
        ],
    )

    # Remove entries for this week that are not in the top 18
    CommentsOfTheWeekEntry.objects.filter(
        week_start_date=week_start_date,
    ).exclude(
        id__in=[entry.id for entry in created_entries],
    ).delete()


def privatize_user_comments(user) -> int:
    """
    Sets is_private=True on all of the user's comments that have no descendant
    comments authored by a different user. Skips comments that already have
    replies (direct or nested) from other users, since hiding those would break
    the conversation context for the other participants.

    Returns the number of comments that were privatized.
    """
    from django.db.models import Q

    user_comments = list(
        Comment.objects.filter(author=user).values("id", "root_id", "is_private")
    )
    if not user_comments:
        return 0

    # Collect thread root IDs: root-level comments are their own root
    thread_root_ids: set[int] = set()
    for c in user_comments:
        if c["root_id"] is None:
            thread_root_ids.add(c["id"])
        else:
            thread_root_ids.add(c["root_id"])

    # Load every comment in those threads so we can traverse the reply tree
    all_thread_comments = list(
        Comment.objects.filter(
            Q(id__in=thread_root_ids) | Q(root_id__in=thread_root_ids)
        ).values("id", "author_id", "parent_id")
    )

    children_map: dict[int, list[int]] = defaultdict(list)
    for c in all_thread_comments:
        if c["parent_id"] is not None:
            children_map[c["parent_id"]].append(c["id"])
    comment_author_map = {c["id"]: c["author_id"] for c in all_thread_comments}

    def has_non_user_descendant(comment_id: int) -> bool:
        stack = list(children_map.get(comment_id, []))
        while stack:
            child_id = stack.pop()
            if comment_author_map.get(child_id) != user.id:
                return True
            stack.extend(children_map.get(child_id, []))
        return False

    to_privatize = [
        c["id"]
        for c in user_comments
        if not c["is_private"] and not has_non_user_descendant(c["id"])
    ]

    if to_privatize:
        Comment.objects.filter(id__in=to_privatize).update(is_private=True)
    return len(to_privatize)


def get_publishable_bot_private_comments(project: Project) -> QuerySet[Comment]:
    """
    Bots' private comments on the project's questions whose community
    prediction is already revealed.
    """
    return Comment.objects.filter(
        on_post__default_project=project,
        author__is_bot=True,
        on_post__question__cp_reveal_time__lt=timezone.now(),
        is_private=True,
    )


def publish_bot_private_comments(project: Project) -> int:
    """
    Makes the publishable bot private comments public and refreshes the
    project's post comment counts, which a bulk update leaves stale.
    Returns the number published.
    """
    published_count = get_publishable_bot_private_comments(project).update(
        is_private=False
    )
    stale_count_posts = (
        Post.objects.filter(default_project=project)
        .annotate(
            public_comment_count=Count(
                "comments",
                filter=Q(comments__is_private=False, comments__is_soft_deleted=False),
            )
        )
        .exclude(comment_count=F("public_comment_count"))
    )
    for post in stale_count_posts:
        post.update_comment_count()

    return published_count
