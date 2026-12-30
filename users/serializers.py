from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from comments.models import KeyFactor
from scoring.models import LeaderboardEntry
from users.constants import ReservedTermReason, reserved_username_terms
from users.models import User, UserCampaignRegistration
from users.services.bots_management import get_max_bots
from users.services.reserved_usernames import find_reserved_term
from users.services.username_scripts import mixes_scripts

RESERVED_USERNAME_MESSAGES = {
    ReservedTermReason.PRODUCT_NAME: (
        'Usernames can\'t include "{term}" or other Metaculus product names, '
        "so they aren't mistaken for official accounts. "
        "Choose a different username."
    ),
    ReservedTermReason.STAFF_ROLE: (
        'Usernames can\'t include "{term}" or similar role names, '
        "so they aren't mistaken for Metaculus staff. "
        "Choose a different username."
    ),
    ReservedTermReason.RESERVED_NAME: (
        "This username is reserved. Choose a different username."
    ),
}


class BaseUserSerializer(serializers.ModelSerializer):
    metadata = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "is_bot",
            "is_staff",
            "metadata",
        )

    def get_metadata(self, obj: User):
        data = obj.metadata
        if data is None or not isinstance(data, dict):
            return data
        # only bot_details is public, other public fields may be added
        return {key: value for key, value in data.items() if key == "bot_details"}


class UserPublicSerializer(serializers.ModelSerializer):
    formerly_known_as = serializers.SerializerMethodField()
    metadata = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "date_joined",
            "bio",
            "website",
            "formerly_known_as",
            "is_active",
            "is_spam",
            "is_bot",
            "twitter",
            "linkedin",
            "facebook",
            "github",
            "good_judgement_open",
            "kalshi",
            "manifold",
            "infer",
            "hypermind",
            "occupation",
            "location",
            "profile_picture",
            "metadata",
        )

    def get_formerly_known_as(self, obj: User):
        return obj.get_formerly_known_as()

    def get_metadata(self, obj: User):
        data = obj.metadata
        if data is None or not isinstance(data, dict):
            return data
        # only bot_details is public, other public fields may be added
        return {key: value for key, value in data.items() if key == "bot_details"}


class UserPrivateSerializer(UserPublicSerializer):
    metadata = serializers.JSONField(read_only=True)
    registered_campaigns = serializers.SerializerMethodField()
    should_suggest_keyfactors = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()
    metaculus_news_subscription = serializers.SerializerMethodField()
    max_bots = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = UserPublicSerializer.Meta.fields + (
            "email",
            "is_superuser",
            "is_staff",
            "unsubscribed_mailing_tags",
            "hide_community_prediction",
            "is_onboarding_complete",
            "registered_campaigns",
            "should_suggest_keyfactors",
            "prediction_expiration_percent",
            "app_theme",
            "interface_type",
            "language",
            "api_access_tier",
            "api_forecasting_access",
            "is_primary_bot",
            "max_bots",
            "has_password",
            "username_set_at",
            "metaculus_news_subscription",
            "automatically_follow_on_predict",
            "follow_notify_cp_change_threshold",
            "follow_notify_comments_frequency",
            "follow_notify_milestone_step",
            "follow_notify_on_status_change",
        )

    def get_registered_campaigns(self, user: User):
        return [
            {
                "key": campaign.key,
                "details": campaign.details,
            }
            for campaign in UserCampaignRegistration.objects.filter(user=user)
            .exclude(key__isnull=True)
            .all()
        ]

    def get_should_suggest_keyfactors(self, user: User) -> bool:
        if user.is_bot or user.is_superuser:
            return False

        return (
            KeyFactor.objects.filter(comment__author=user).exists()
            or LeaderboardEntry.objects.filter(user=user, medal__isnull=False).exists()
        )

    def get_has_password(self, user: User) -> bool:
        return user.has_usable_password()

    def get_metaculus_news_subscription(self, user: User) -> bool:
        return user.project_subscriptions.filter(project__slug="platform").exists()

    def get_max_bots(self, user: User) -> int | None:
        return get_max_bots(user)


class UserPrivateDataAccessSerializer(UserPrivateSerializer):
    project_data_access = serializers.SerializerMethodField()

    class Meta(UserPrivateSerializer.Meta):
        fields = UserPrivateSerializer.Meta.fields + ("project_data_access",)

    def get_project_data_access(self, user: User):
        entries = (
            user.data_accesses.filter(project_id__isnull=False)
            .values("project_id", "api_access_tier")
            .distinct()
        )
        return list(entries)


class UserUpdateProfileSerializer(serializers.ModelSerializer):
    website = serializers.URLField(allow_blank=True, max_length=100)
    metaculus_news_subscription = serializers.BooleanField(required=False)
    follow_notify_cp_change_threshold = serializers.FloatField(
        min_value=0, max_value=1, allow_null=True, required=False
    )
    follow_notify_milestone_step = serializers.FloatField(
        min_value=0, max_value=1, allow_null=True, required=False
    )
    follow_notify_comments_frequency = serializers.IntegerField(
        min_value=1, allow_null=True, required=False
    )

    class Meta:
        model = User
        fields = (
            "bio",
            "website",
            "twitter",
            "linkedin",
            "facebook",
            "github",
            "good_judgement_open",
            "kalshi",
            "manifold",
            "infer",
            "hypermind",
            "occupation",
            "location",
            "profile_picture",
            "unsubscribed_mailing_tags",
            "hide_community_prediction",
            "is_onboarding_complete",
            "prediction_expiration_percent",
            "app_theme",
            "interface_type",
            "language",
            "automatically_follow_on_predict",
            "follow_notify_cp_change_threshold",
            "follow_notify_comments_frequency",
            "follow_notify_milestone_step",
            "follow_notify_on_status_change",
            "metaculus_news_subscription",
            "api_forecasting_access",
        )


class BotUpdateProfileSerializer(UserUpdateProfileSerializer):
    class Meta(UserUpdateProfileSerializer.Meta):
        fields = UserUpdateProfileSerializer.Meta.fields + ("username",)


def validate_username(value: str) -> str:
    # create_user NFKC-normalizes too, so check the name that will be stored
    value = User.normalize_username(value)

    if "@" in value:
        raise serializers.ValidationError(
            "Usernames can't contain @. They are public, so don't use your email "
            "address."
        )

    value = serializers.RegexField(
        r"^\w([\w.+-]*\w)?$",
        error_messages={
            "invalid": (
                "Enter a valid username. This value may contain only letters, "
                "numbers, and ./+/-/_ characters."
            )
        },
    ).run_validation(value)

    if term := find_reserved_term(value):
        _, reason = reserved_username_terms[term]
        raise serializers.ValidationError(
            RESERVED_USERNAME_MESSAGES[reason].format(term=term)
        )

    if mixes_scripts(value):
        raise serializers.ValidationError(
            "Usernames can't mix letters from different alphabets "
            "(like Latin and Cyrillic). Use letters from one alphabet."
        )

    if User.objects.filter(username__iexact=value).exists():
        raise serializers.ValidationError("The username is already taken")

    return value


def validate_username_change(user: User, username: str):
    username = validate_username(username)

    if old_usernames := user.get_old_usernames():
        _, change_date = old_usernames[-1]

        if (timezone.now() - change_date) < timedelta(days=180):
            raise ValidationError("can only change username once every 180 days")

    return username


class UserFilterSerializer(serializers.Serializer):
    search = serializers.CharField(required=False, min_length=3)
    post_id = serializers.IntegerField(required=False)

    def validate(self, attrs):
        if not attrs.get("search") and not attrs.get("post_id"):
            raise serializers.ValidationError(
                "At least one of 'search' or 'post_id' is required."
            )
        return attrs


class UserLookupFilterSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.IntegerField(), required=False, max_length=100
    )
    usernames = serializers.ListField(
        child=serializers.CharField(), required=False, max_length=100
    )

    def validate(self, attrs):
        if len(attrs) != 1:
            raise serializers.ValidationError("Provide either 'ids' or 'usernames'.")
        return attrs


class UserLookupSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "is_active",
            "is_spam",
            "is_bot",
            "bot_owner_id",
            "newsletter_optin",
        )


class PasswordChangeSerializer(serializers.Serializer):
    password = serializers.CharField()
    new_password = serializers.CharField()

    def validate(self, attrs):
        if attrs["new_password"] == attrs["password"]:
            raise serializers.ValidationError(
                "New password should not match the old one"
            )

        return attrs


class EmailChangeSerializer(serializers.Serializer):
    password = serializers.CharField()
    email = serializers.EmailField(max_length=254)


class UserCampaignRegistrationSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserCampaignRegistration
        fields = ("details", "key")
