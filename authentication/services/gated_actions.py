import json
import logging

from django.conf import settings
from django.core.cache import cache
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from comments.serializers.common import CommentWriteSerializer
from comments.services.common import perform_create_comment
from posts.models import Post, Vote
from posts.serializers import get_subscription_serializer_by_type
from posts.services.common import vote_post
from posts.services.subscriptions import update_post_subscriptions
from questions.models import Forecast
from questions.serializers.common import ForecastWriteSerializer
from questions.services.forecasts import (
    get_projects_without_forecasts,
    validate_and_create_forecasts,
)
from users.models import User

logger = logging.getLogger(__name__)

# The only guard against arbitrary-size payloads reaching Redis: the RAW
# payload is stored, and DRF serializers silently ignore unknown fields.
# TODO: replace this with stricter validation for forecast serialization
MAX_ACTION_PAYLOAD_BYTES = 64 * 1024
MAX_FORECAST_ITEMS = 10

PENDING_ACTION_KEY = "email_link:action:{user_id}"


def _pending_action_key(user_id: int) -> str:
    return PENDING_ACTION_KEY.format(user_id=user_id)


def set_pending_action(user_id: int, action_type: str, payload) -> None:
    """
    Store (overwrite) the user's single pending gated action - latest wins.
    """
    cache.set(
        _pending_action_key(user_id),
        {
            "type": action_type,
            "payload": payload,
            "requested_at": timezone.now().isoformat(),
        },
        timeout=settings.AUTH_EMAIL_LINK_TIMEOUT,
    )


def clear_pending_action(user_id: int) -> None:
    """
    An action-less request must not leave an older pending action behind.
    """
    cache.delete(_pending_action_key(user_id))


def pop_pending_action(user_id: int) -> dict | None:
    """
    Atomically fetch-and-delete the pending action. A plain cache.get +
    cache.delete is a read-then-write race: two concurrent verifies of the
    same token could both read the entry before either deletes it and apply
    the action twice. GETDEL collapses both into one round trip, so exactly
    one caller receives the entry.
    """
    client = cache.client
    raw = client.get_client(write=True).getdel(
        client.make_key(_pending_action_key(user_id))
    )
    if raw is None:
        return None
    return client.decode(raw)


class BaseGatedAction:
    slug: str

    def validate(self, payload):
        """Capture-time validation, so bad payloads are rejected while the
        user is still present. Raises DRF ValidationError; returns the
        validated (coerced) payload."""
        raise NotImplementedError

    def apply(self, user: User, payload) -> dict | None:
        """Click-time application: re-validates state/permissions, then calls
        the same service functions the production endpoints use. Failures
        raise DRF exceptions; apply_pending_action logs them. May return a
        JSON-serializable result, passed as is to the sign-in response."""
        raise NotImplementedError


def _get_viewable_post(user: User, post_id: int) -> Post:
    return get_object_or_404(Post.objects.filter_permission(user=user), pk=post_id)


class PostVoteAction(BaseGatedAction):
    slug = "post_vote"

    def validate(self, payload) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError(
                {"gated_action": ["post_vote payload must be an object"]}
            )
        return {
            "post": serializers.IntegerField().run_validation(payload.get("post")),
            "direction": serializers.ChoiceField(
                choices=Vote.VoteDirection.choices
            ).run_validation(payload.get("direction")),
        }

    def apply(self, user: User, payload) -> None:
        data = self.validate(payload)
        post = _get_viewable_post(user, data["post"])

        vote_post(post, user, data["direction"])


class PostSubscribeAction(BaseGatedAction):
    slug = "post_subscribe"

    def validate(self, payload) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError(
                {"gated_action": ["post_subscribe payload must be an object"]}
            )
        serializers.IntegerField().run_validation(payload.get("post"))
        items = serializers.ListField().run_validation(payload.get("subscriptions"))
        for item in items:
            serializer = get_subscription_serializer_by_type(item.get("type"))(
                data={k: v for k, v in item.items() if k != "id"}
            )
            serializer.is_valid(raise_exception=True)

        return payload

    def apply(self, user: User, payload) -> None:
        post = _get_viewable_post(user, payload["post"])

        update_post_subscriptions(user, post, payload["subscriptions"])


class ForecastAction(BaseGatedAction):
    slug = "forecast"

    def validate(self, payload) -> list:
        items = serializers.ListField(
            min_length=1, max_length=MAX_FORECAST_ITEMS
        ).run_validation(payload)
        # Captured while signed out, so only public questions are valid; any
        # other id fails exactly like a missing one
        serializer = ForecastWriteSerializer(
            data=items, many=True, context={"user": None}
        )
        serializer.is_valid(raise_exception=True)

        return payload

    def apply(self, user: User, payload) -> dict:
        serializer = ForecastWriteSerializer(
            data=payload, many=True, context={"user": user}
        )
        serializer.is_valid(raise_exception=True)

        # Must precede the save, which marks the posts as forecasted
        first_forecast_project_ids = get_projects_without_forecasts(
            user, [forecast["question"] for forecast in serializer.validated_data]
        )

        validate_and_create_forecasts(
            user=user,
            validated_data=serializer.validated_data,
            source=Forecast.SourceChoices.UI,
        )

        return {"first_forecast_project_ids": first_forecast_project_ids}


class CreateCommentAction(BaseGatedAction):
    slug = "create_comment"

    def validate(self, payload) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError(
                {"gated_action": ["create_comment payload must be an object"]}
            )
        # Captured while signed out, so only public posts are valid; any other
        # id fails exactly like a missing one
        serializer = CommentWriteSerializer(data=payload, context={"user": None})
        serializer.is_valid(raise_exception=True)

        return payload

    def apply(self, user: User, payload) -> None:
        serializer = CommentWriteSerializer(data=payload, context={"user": user})
        serializer.is_valid(raise_exception=True)

        perform_create_comment(user=user, **serializer.validated_data)


GATED_ACTIONS: dict[str, BaseGatedAction] = {
    action.slug: action
    for action in [
        PostVoteAction(),
        PostSubscribeAction(),
        ForecastAction(),
        CreateCommentAction(),
    ]
}


def validate_gated_action(action) -> tuple[str, object]:
    """
    Capture-time entry point: envelope shape, payload size cap, handler
    validation. Returns (slug, raw_payload) - the RAW payload is what gets
    stored; handlers re-validate it at apply time.
    """
    if not isinstance(action, dict):
        raise ValidationError({"gated_action": ["Must be an object with type/payload"]})

    slug = action.get("type")
    payload = action.get("payload")

    if slug not in GATED_ACTIONS:
        raise ValidationError({"gated_action": [f"Unknown action type: {slug}"]})

    if len(json.dumps(payload, default=str).encode()) > MAX_ACTION_PAYLOAD_BYTES:
        raise ValidationError({"gated_action": ["Payload is too large"]})

    GATED_ACTIONS[slug].validate(payload)

    return slug, payload


def apply_gated_action(user: User, slug: str, payload) -> dict | None:
    """
    Apply one already-resolved gated action and log the outcome. Never raises:
    an action failure must not roll back a sign-in that already succeeded.
    """
    try:
        result = GATED_ACTIONS[slug].apply(user, payload)

        logger.info(f"Gated action {slug} applied for user {user.id}")
        return result
    except Exception:
        logger.exception(f"Gated action {slug} failed for user {user.id}")
        return None


def validate_and_apply_gated_action(user: User, action) -> dict | None:
    """
    Validate a raw action envelope and apply it in one shot, best-effort. Never
    raises. For flows where capture and apply happen in the same authenticated
    request (social auth), so there is no Redis round trip to bridge them.
    """
    if not action:
        return None

    try:
        slug, payload = validate_gated_action(action)
    except Exception as exc:
        logger.warning(f"Invalid inline gated action for user {user.id}: {exc}")
        return None

    return apply_gated_action(user, slug, payload)


def apply_pending_action(user: User) -> dict | None:
    """
    Pop and apply the user's pending gated action. Never raises - sign-in must
    not be rolled back by action failure. Returns the action's result, if any.
    """
    try:
        entry = pop_pending_action(user.id)

        if entry is None:
            logger.info(f"email_link: no pending action for user={user.id}")
            return None

        return apply_gated_action(user, entry["type"], entry["payload"])
    except Exception as exc:
        logger.warning(
            f"email_link: could not apply pending action for user={user.id}: {exc}"
        )
        return None
