from typing import Iterable

from django.db.models import Q
from django.db.models.query import QuerySet
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from authentication.auth import FallbackTokenAuthentication
from comments.constants import COMMENT_TEXT_MAX_LENGTH, TimeWindow
from comments.models import Comment, KeyFactor, CommentsOfTheWeekEntry
from comments.utils import comments_extract_user_mentions_mapping
from posts.models import Post
from posts.services.common import get_posts_staff_users
from projects.permissions import ObjectPermission
from questions.serializers.common import ForecastSerializer
from users.models import User
from users.serializers import BaseUserSerializer
from utils.dtypes import flatten, generate_map_from_list
from utils.frontend import build_frontend_url
from utils.translation import defer_unused_translations
from .key_factors import serialize_key_factors_many, KeyFactorWriteSerializer


# `sort` goes straight into order_by(), which follows any relation path it is given
COMMENT_SORT_FIELDS = (
    "created_at",
    "vote_score",
    "cmm_count",
    "key_factor_votes_score",
)
COMMENT_SORT_CHOICES = [
    *COMMENT_SORT_FIELDS,
    *(f"-{field}" for field in COMMENT_SORT_FIELDS),
    "relevance",
]


class CommentFilterSerializer(serializers.Serializer):
    parent_isnull = serializers.BooleanField(required=False, allow_null=True)
    post = serializers.IntegerField(required=False, allow_null=True)
    author = serializers.IntegerField(required=False, allow_null=True)
    author_is_staff = serializers.BooleanField(required=False, allow_null=True)
    sort = serializers.ChoiceField(
        choices=COMMENT_SORT_CHOICES, required=False, allow_null=True
    )
    focus_comment_id = serializers.IntegerField(required=False, allow_null=True)
    focus_thread_only = serializers.BooleanField(required=False, default=False)
    is_private = serializers.BooleanField(required=False, allow_null=True)
    include_deleted = serializers.BooleanField(required=False, allow_null=True)
    last_viewed_at = serializers.DateTimeField(required=False, allow_null=True)
    time_window = serializers.ChoiceField(
        choices=TimeWindow.choices,
        required=False,
        allow_null=True,
    )
    search = serializers.CharField(required=False, allow_null=True, min_length=3)
    exclude_bots = serializers.BooleanField(required=False, default=False)
    exclude_bots_only_project = serializers.BooleanField(required=False, default=False)
    post_status = serializers.ChoiceField(
        choices=Post.CurationStatus.choices,
        required=False,
        allow_null=True,
    )

    def validate_post(self, value: int):
        try:
            return Post.objects.get(pk=value)
        except Post.DoesNotExist:
            raise ValidationError("Post Does not exist")

    def validate(self, attrs):
        sort = attrs.get("sort")
        search = attrs.get("search")
        if sort == "relevance" and not search:
            raise ValidationError({"sort": "Relevance sort requires a search query."})

        return attrs


class CommentSerializer(serializers.ModelSerializer):
    author = BaseUserSerializer()
    changed_my_mind = serializers.SerializerMethodField(read_only=True)
    text = serializers.SerializerMethodField()
    on_post_data = serializers.SerializerMethodField()
    included_forecast = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Comment
        fields = (
            "id",
            "author",
            "parent_id",
            "root_id",
            "created_at",
            "text_edited_at",
            "is_soft_deleted",
            "text",
            "is_text_archived",
            "on_post",
            "on_post_data",
            "included_forecast",
            "is_private",
            "vote_score",
            "changed_my_mind",
            "is_pinned",
            "key_factor_votes_score",
        )

    def get_changed_my_mind(self, comment: Comment) -> dict[str, bool | int]:
        changed_my_mind_count = 0
        user_has_changed_my_mind = False

        if hasattr(comment, "changed_my_mind_count") and hasattr(
            comment, "user_has_changed_my_mind"
        ):
            changed_my_mind_count = comment.changed_my_mind_count
            user_has_changed_my_mind = comment.user_has_changed_my_mind

        return {
            "count": changed_my_mind_count,
            "for_this_user": user_has_changed_my_mind,
        }

    def get_text(self, value: Comment):
        if value.is_soft_deleted:
            return _("deleted")

        if not value.is_text_archived or not self._reader_is_an_api_client():
            return value.text

        url = build_frontend_url(f"/api/comments/{value.id}/")

        return (
            f"{value.text}... \n\n### WARNING: Content Truncated"
            "\nThis comment has been archived to save space."
            f"\nTo retrieve full content, please visit [{url}]({url})"
        )

    def _reader_is_an_api_client(self) -> bool:
        """
        Whether the truncation notice has to be spelled out in the text itself.

        The web front end renders a "load the rest" button off
        `is_text_archived`, so a notice in the body would sit right next to the
        button that already does the job. A script has no such affordance, so
        it gets the pointer inline.

        An API key is the thing the front end never uses: web users arrive
        through `SessionJWTAuthentication` or a session cookie, while keys are
        documented as bot-only (see `DEFAULT_AUTHENTICATION_CLASSES`). Absent a
        request — internal callers that serialize without one — nothing is
        added, since there is no client to inform.
        """

        request = self.context.get("request")

        return isinstance(
            getattr(request, "successful_authenticator", None),
            FallbackTokenAuthentication,
        )

    def get_on_post_data(self, value: Comment):
        """
        Minimalistic serialization version of post object
        Could be replaced with `serialize_post_many` call
        in `serialize_comment_many` function in the future
        """

        return {"id": value.on_post_id, "title": getattr(value.on_post, "title", "")}

    def get_included_forecast(self, value: Comment):
        if value.is_soft_deleted or not value.included_forecast:
            return None
        return ForecastSerializer(value.included_forecast).data


class OldAPICommentWriteSerializer(serializers.Serializer):
    comment_text = serializers.CharField(
        required=True, max_length=COMMENT_TEXT_MAX_LENGTH
    )
    question = serializers.PrimaryKeyRelatedField(required=True, queryset=Post.objects)
    submit_type = serializers.ChoiceField(required=True, choices=["N", "S"])
    include_latest_prediction = serializers.BooleanField(required=False)

    def validated_question(self, value):
        return Post.objects.get(pk=value)


class CommentWriteSerializer(serializers.ModelSerializer):
    on_post = serializers.IntegerField(required=True)
    parent = serializers.IntegerField(required=False, allow_null=True)
    is_private = serializers.BooleanField(required=False, default=False)
    included_forecast = serializers.BooleanField(required=False, default=False)
    text = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=COMMENT_TEXT_MAX_LENGTH,
    )
    key_factors = KeyFactorWriteSerializer(many=True, allow_null=True, required=False)

    class Meta:
        model = Comment
        fields = (
            "on_post",
            "parent",
            "included_forecast",
            "is_private",
            "text",
            "key_factors",
        )

    def get_visible_posts(self) -> QuerySet[Post]:
        """
        With a user in context, posts they can't view are treated exactly like
        missing ones, so their ids can't be probed.
        """

        if "user" in self.context:
            return Post.objects.filter_permission(user=self.context["user"])

        return Post.objects.all()

    def validate_on_post(self, value):
        post = self.get_visible_posts().filter(pk=value).first()

        if not post:
            raise ValidationError("Post does not exist")

        return post

    def validate_parent(self, value):
        if not value:
            return value

        # Gated replies are first validated while signed out.
        visible = Q(is_private=False)
        user = self.context.get("user")
        if user:
            visible |= Q(author_id=user.id)

        parent = Comment.objects.filter(
            visible,
            pk=value,
            on_post__in=self.get_visible_posts(),
            is_soft_deleted=False,
        ).first()

        if not parent:
            raise ValidationError("Comment does not exist")

        return parent

    def validate(self, attrs: dict) -> dict:
        text = attrs.get("text")
        key_factors = attrs.get("key_factors") or []

        # Comment is not required to have text if it has a BaseRate/News key factor
        has_sufficient_kf = any(
            x for x in key_factors if x.get("base_rate") or x.get("news")
        )

        if not text and not has_sufficient_kf:
            raise ValidationError({"text": "Comment text is required"})

        return attrs


def serialize_comment(
    comment: Comment,
    current_user: User | None = None,
    mentions: list[User] | None = None,
    author_staff_permission: ObjectPermission = None,
    key_factors: list[KeyFactor] = None,
    request=None,
) -> dict:
    mentions = mentions or []
    serialized_data = CommentSerializer(
        comment, context={"current_user": current_user, "request": request}
    ).data

    # Permissions
    # serialized_data["user_permission"] = post.user_permission

    serialized_data["mentioned_users"] = BaseUserSerializer(mentions, many=True).data

    # Annotate user's vote
    serialized_data["vote_score"] = getattr(
        comment, "annotated_vote_score", comment.vote_score
    )
    serialized_data["user_vote"] = comment.user_vote
    serialized_data["author_staff_permission"] = author_staff_permission

    serialized_data["is_current_content_translated"] = (
        comment.is_current_content_translated()
    )
    serialized_data["key_factors"] = key_factors or []

    return serialized_data


def serialize_comment_many(
    comments: QuerySet[Comment] | list[Comment],
    current_user: User | None = None,
    with_key_factors: bool = False,
    request=None,
) -> list[dict]:
    current_user = (
        current_user if current_user and current_user.is_authenticated else None
    )

    # Get original ordering of the comments
    ids = [p.pk for p in comments]
    qs = defer_unused_translations(
        Comment.objects.filter(pk__in=[c.pk for c in comments]), "on_post"
    )

    qs = qs.select_related(
        "included_forecast__question", "author", "on_post"
    ).prefetch_related("key_factors")
    if current_user:
        qs = qs.annotate_user_vote(current_user)

    qs = qs.annotate_cmm_info(current_user)

    # Restore the original ordering
    objects = list(qs.all())
    objects.sort(key=lambda obj: ids.index(obj.id))

    # Extracting staff users
    post_staff_users_map = get_posts_staff_users(
        {c.on_post for c in objects if c.on_post}
    )
    mentions_map = comments_extract_user_mentions_mapping(objects)

    # Extracting key factors
    comment_key_factors_map = {}
    if with_key_factors:
        comment_key_factors_map = generate_map_from_list(
            serialize_key_factors_many(
                flatten(
                    [c.key_factors.all() for c in objects if not c.is_soft_deleted]
                ),
                current_user=current_user,
            ),
            key=lambda x: x["comment_id"],
        )

    return [
        serialize_comment(
            comment,
            current_user,
            mentions=mentions_map.get(comment.id),
            author_staff_permission=(
                post_staff_users_map.get(comment.on_post, {}).get(comment.author_id)
            ),
            key_factors=comment_key_factors_map.get(comment.id),
            request=request,
        )
        for comment in objects
    ]


def serialize_comments_of_the_week_many(
    entries: Iterable[CommentsOfTheWeekEntry],
):
    # Get original ordering of the comments
    ids = [p.pk for p in entries]
    qs = CommentsOfTheWeekEntry.objects.filter(pk__in=ids).select_related("comment")

    # Restore the original ordering
    objects = list(qs.all())
    objects.sort(key=lambda obj: ids.index(obj.id))

    comments_map = {
        c["id"]: c
        for c in serialize_comment_many(
            [c.comment for c in objects], with_key_factors=True
        )
    }

    return [
        {
            "score": entry.score,
            "votes_score": entry.votes_score,
            "changed_my_mind_count": entry.changed_my_mind_count,
            "key_factor_votes_score": entry.key_factor_votes_score,
            "excluded": entry.excluded,
            # Comment data
            "comment": comments_map[entry.comment_id],
        }
        for entry in objects
    ]
