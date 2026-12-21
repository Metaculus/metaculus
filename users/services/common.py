from datetime import timedelta

import requests
from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.db import transaction, IntegrityError
from django.db.models import Case, IntegerField, Q, QuerySet, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from social_django.models import UserSocialAuth

from authentication.jwt_session import credential_lock, revoke_all_user_tokens
from authentication.models import ApiKey
from comments.models import Comment, KeyFactor
from comments.services.common import soft_delete_comment
from comments.services.key_factors.deletion import delete_key_factors
from notifications.constants import MailingTags
from posts.models import Post
from posts.services.common import get_post_permission_for_user
from posts.services.subscriptions import (
    disable_global_cp_reminders,
    enable_global_cp_reminders,
)
from projects.models import ProjectUserPermission
from projects.permissions import ObjectPermission
from users.models import User, UserCampaignRegistration, UserSpamActivity
from users.serializers import UserPrivateSerializer
from users.services.spam_detection import (
    PROFILE_SPAM_DEACTIVATE_THRESHOLD,
    PROFILE_SPAM_REPORT_THRESHOLD,
    send_bot_deactivation_email,
    send_deactivation_email,
    send_suspected_spam_to_admins_email,
)
from utils.cache import cached_singleton
from utils.frontend import build_frontend_url


@cached_singleton(timeout=60 * 60)
def get_recently_active_user_ids() -> set[int]:
    """
    Returns the set of user IDs with at least one non-deleted comment
    in the last year. Cached for 1 hour.
    """
    one_year_ago = timezone.now() - timedelta(days=365)
    return set(
        Comment.objects.filter(
            is_soft_deleted=False,
            created_at__gte=one_year_ago,
        )
        .values_list("author_id", flat=True)
        .distinct()
    )


def get_users(
    search: str | None = None,
    post_id: int | None = None,
    user: User | None = None,
) -> QuerySet[User]:
    """
    Applies filtering on the User QuerySet.

    When post_id is provided, users relevant to that post are prioritized:
    - Users who have commented on the post
    - The post author and coauthors
    - Users with explicit permissions on the post's default project

    Non-priority users are filtered to only those who are active and have
    posted a non-deleted comment in the last year.

    The requesting user is passed to verify they have permission to view
    the post before exposing its project members.
    """
    qs = User.objects.filter(is_active=True)

    # Search
    if search:
        qs = qs.annotate(
            full_match=Case(
                When(username__iexact=search, then=1),
                default=0,
                output_field=IntegerField(),
            )
        ).filter(username__icontains=search)

    # Annotate relevance when post_id is provided
    if post_id:
        post = get_object_or_404(Post, pk=post_id)

        # Verify the requesting user has permission to view this post
        permission = get_post_permission_for_user(post, user=user)
        ObjectPermission.can_view(permission, raise_exception=True)

        # Collect user IDs of commenters on this post
        commenter_ids = (
            Comment.objects.filter(
                on_post_id=post_id, is_soft_deleted=False, is_private=False
            )
            .values_list("author_id", flat=True)
            .distinct()
        )

        # Collect post author and coauthor IDs
        author_ids = [post.author_id]
        author_ids.extend(post.coauthors.values_list("id", flat=True))

        permission_user_ids = ProjectUserPermission.objects.filter(
            project_id=post.default_project_id
        ).values_list("user_id", flat=True)

        qs = qs.annotate(
            is_commenter=Case(
                When(id__in=commenter_ids, then=1),
                default=0,
                output_field=IntegerField(),
            ),
            is_author=Case(
                When(id__in=author_ids, then=1),
                default=0,
                output_field=IntegerField(),
            ),
            has_permission=Case(
                When(id__in=permission_user_ids, then=1),
                default=0,
                output_field=IntegerField(),
            ),
        )

        if search:
            # Keep priority users + recently active users only
            recently_active_user_ids = get_recently_active_user_ids()
            qs = qs.filter(
                Q(id__in=commenter_ids)
                | Q(id__in=author_ids)
                | Q(id__in=permission_user_ids)
                | Q(id__in=recently_active_user_ids)
            )
            return qs.order_by(
                "-is_commenter",
                "-is_author",
                "-has_permission",
                "-full_match",
                "username",
            )
        else:
            # No search query: return only relevant users
            return qs.filter(
                Q(id__in=commenter_ids)
                | Q(id__in=author_ids)
                | Q(id__in=permission_user_ids)
            ).order_by(
                "-is_commenter",
                "-is_author",
                "-has_permission",
                "username",
            )

    if search:
        # Without post_id, only return recently active users
        recently_active_user_ids = get_recently_active_user_ids()
        qs = qs.filter(id__in=recently_active_user_ids)
        return qs.order_by("-full_match", "username")

    return qs


def get_users_by_usernames(usernames: list[str]) -> list[User]:
    if not usernames:
        return User.objects.none()

    queries = Q()
    for username in usernames:
        queries |= Q(username__iexact=username)

    users = User.objects.filter(queries).distinct("pk")
    fetched_usernames = {u.username for u in users}

    for username in usernames:
        if username not in fetched_usernames:
            raise ValidationError(f"User {username} does not exist")

    return users


def change_user_password(user: User, new_password: str) -> None:
    """
    Change user's password and revoke all existing tokens.
    """
    validate_password(new_password, user=user)
    user.set_password(new_password)

    with credential_lock(user):
        user.save(update_fields=["password"])
        revoke_all_user_tokens(user)


def user_unsubscribe_tags(user: User, tags: list[str]) -> None:
    # Newly excluded tags
    to_disable = set(tags) - set(user.unsubscribed_mailing_tags)
    to_enable = set(user.unsubscribed_mailing_tags) - set(tags)

    # If user wants to disable CP Change reminders
    if MailingTags.FORECASTED_CP_CHANGE in to_disable:
        disable_global_cp_reminders(user)

    if MailingTags.FORECASTED_CP_CHANGE in to_enable:
        enable_global_cp_reminders(user)

    user.unsubscribed_mailing_tags = tags


def register_user_to_campaign(user: User, campaign_key: str, campaign_data: dict):
    try:
        UserCampaignRegistration.objects.create(
            user=user, key=campaign_key, details=campaign_data
        )

        if settings.CAMPAIGN_USER_REGISTRATION_HOOK_KEY_URL_PAIR is not None:
            [key, url] = settings.CAMPAIGN_USER_REGISTRATION_HOOK_KEY_URL_PAIR.split(
                ","
            )

            if key == campaign_key:
                requests.post(
                    url,
                    headers={
                        "Accept": "application/json",
                        "Content-Type": "application/json",
                    },
                    json={
                        "user": UserPrivateSerializer(user).data,
                        "registration_data": campaign_data,
                    },
                )
    except IntegrityError:
        raise ValidationError("User already registered")


@transaction.atomic
def soft_delete_user(user: User) -> None:
    user.is_active = False

    comments = user.comment_set.filter(is_soft_deleted=False).select_related("on_post")
    for comment in comments:
        # Soft-delete comments and update counters
        soft_delete_comment(comment)

    user.posts.update(curation_status=Post.CurationStatus.DELETED)

    user.save()


@transaction.atomic
def mark_user_as_spam(user: User) -> None:
    user.is_spam = True
    soft_delete_user(user)


@transaction.atomic
def handle_profile_spam(
    profile: User,
    rejected_data: dict,
    spam_confidence: float,
    reason: str,
    notify_admins: bool = True,
) -> bool:
    """
    Acts on a profile spam check of the bio and website in rejected_data. At
    PROFILE_SPAM_REPORT_THRESHOLD or above the flag is recorded as a
    UserSpamActivity; above PROFILE_SPAM_DEACTIVATE_THRESHOLD the profile is
    deactivated, otherwise staff are emailed to review it.
    Returns whether the profile was deactivated.
    """
    if spam_confidence < PROFILE_SPAM_REPORT_THRESHOLD:
        return False

    # only what the check assessed, not fields the update left unchanged
    bio = rejected_data.get("bio")
    website = rejected_data.get("website")
    text = "\n\n".join(
        part for part in [bio, website and f"Website: {website}"] if part
    )
    UserSpamActivity.objects.create(
        user=profile,
        reason=reason,
        confidence=spam_confidence,
        content_type=UserSpamActivity.SpamContentType.PROFILE,
        content_id=profile.id,
        text=text,
    )

    if spam_confidence > PROFILE_SPAM_DEACTIVATE_THRESHOLD:
        deactivate_spam_profile(profile, rejected_data)
        return True

    admin_emails = list(
        User.objects.filter(is_staff=True, is_active=True).values_list(
            "email", flat=True
        )
    )
    if notify_admins and admin_emails:
        content_url = build_frontend_url(f"/admin/users/user/{profile.id}/change/")
        transaction.on_commit(
            lambda: send_suspected_spam_to_admins_email(
                admin_emails,
                author=profile,
                content_type=UserSpamActivity.SpamContentType.PROFILE,
                content_url=content_url,
                content_text=text,
            ),
            # a failed staff email mustn't fail the profile update
            robust=True,
        )
    return False


@transaction.atomic
def deactivate_spam_profile(profile: User, rejected_data: dict) -> None:
    """
    Deactivates a profile whose update was rejected as spam, keeping the rejected
    bio and website so staff can review the flag.
    """
    profile.bio = rejected_data.get("bio", profile.bio)
    profile.website = rejected_data.get("website", profile.website)
    mark_user_as_spam(profile)

    owner = profile.bot_owner
    if owner:
        transaction.on_commit(
            lambda: send_bot_deactivation_email(owner.email, profile.username)
        )
    else:
        transaction.on_commit(lambda: send_deactivation_email(profile.email))


@transaction.atomic
def clean_user_data_delete(user: User) -> None:
    # Update User object
    user.is_active = False
    user.bio = ""
    user.old_usernames = []
    user.website = None
    user.twitter = None
    user.linkedin = None
    user.facebook = None
    user.github = None
    user.good_judgement_open = None
    user.kalshi = None
    user.manifold = None
    user.infer = None
    user.hypermind = None
    user.occupation = None
    user.location = None
    if user.profile_picture:
        user.profile_picture.delete(save=False)
    user.metadata = None
    user.unsubscribed_mailing_tags = []
    user.language = None
    user.username = "deleted_user-" + str(user.id)
    user.first_name = ""
    user.last_name = ""
    user.email = ""
    user.set_password(None)
    user.save()

    # Spam flags on the profile keep copies of the flagged bio and website
    UserSpamActivity.objects.filter(
        user=user, content_type=UserSpamActivity.SpamContentType.PROFILE
    ).update(text="", reason="")

    # Comments
    private_comments = user.comment_set.filter(is_private=True)
    delete_key_factors(KeyFactor.objects.filter(comment__in=private_comments))
    private_comments.delete()
    # don't touch public comments

    # Token
    ApiKey.objects.filter(user=user).delete()

    # Social Auth login credentials
    UserSocialAuth.objects.filter(user=user).delete()

    def hard_delete_post(post: Post):
        delete_key_factors(
            KeyFactor.objects.filter(Q(comment__on_post=post) | Q(question__post=post))
        )
        if question := post.question:
            question.delete()
        if group_of_questions := post.group_of_questions:
            group_of_questions.delete()
        if conditional := post.conditional:
            conditional.delete()
        if notebook := post.notebook:
            notebook.delete()
        post.delete()

    posts = user.posts.all()
    for post in posts:
        # keep if there is at least one non-author comment
        if post.comments.exclude(author=user).exists():
            continue
        # keep if there is at least one non-author forecast
        if post.forecasts.exclude(author=user).exists():
            continue
        hard_delete_post(post)
