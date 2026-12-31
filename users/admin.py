import json
from datetime import timedelta

from admin_auto_filters.filters import AutocompleteFilterFactory
from django.contrib import admin, messages
from django.contrib.admin.models import CHANGE, LogEntry
from django.core.exceptions import PermissionDenied
from django.db.models import Count, Exists, F, OuterRef, Q, QuerySet
from django.shortcuts import get_object_or_404, redirect
from django.urls import path, reverse
from django.utils.html import format_html
from django.views.decorators.http import require_POST
from sql_util.aggregates import SubqueryAggregate

from authentication.jwt_session import revoke_all_user_tokens
from authentication.services.common import generate_password_reset_link
from comments.services.common import privatize_user_comments
from projects.models import ProjectUserPermission
from questions.models import Forecast
from users.models import User, UserCampaignRegistration, UserSpamActivity
from users.services.common import (
    clean_user_data_delete,
    handle_profile_spam,
    mark_user_as_spam,
    soft_delete_user,
)
from users.services.spam_detection import (
    CONFIDENCE_THRESHOLD,
    PROFILE_SPAM_REPORT_THRESHOLD,
    check_profile_data_for_spam,
)


class LastLoginFilter(admin.SimpleListFilter):
    title = "Last Login"
    parameter_name = "last_login"

    def lookups(self, request, model_admin):
        return [
            ("0", "Never"),
            ("1", "Within 1 Day of Joining"),
            ("2-7", "2-7 Days after Joining"),
            ("7+", "More than 7 Days after Joining"),
        ]

    def queryset(self, request, queryset):
        if self.value() == "0":
            return queryset.filter(last_login__isnull=True)
        if self.value() == "1":
            return queryset.filter(last_login__lt=F("date_joined") + timedelta(days=1))
        if self.value() == "2-7":
            return queryset.filter(
                last_login__gte=F("date_joined") + timedelta(days=1),
                last_login__lt=F("date_joined") + timedelta(days=7),
            )
        if self.value() == "7+":
            return queryset.filter(last_login__gte=F("date_joined") + timedelta(days=7))
        return queryset


class AuthoredPostsFilter(admin.SimpleListFilter):
    title = "Authored Posts"
    parameter_name = "authored_posts"

    def lookups(self, request, model_admin):
        return [("0", "No Posts"), ("1-3", "1-3 Posts"), ("3+", ">3 Posts")]

    def queryset(self, request, qs):
        qs = qs.annotate(
            authored_posts_count=SubqueryAggregate("posts", aggregate=Count)
        )

        if self.value() == "0":
            return qs.filter(authored_posts_count=0)
        if self.value() == "1-3":
            return qs.filter(authored_posts_count__gt=0, authored_posts_count__lte=3)
        if self.value() == "3+":
            return qs.filter(authored_posts_count__gt=3)

        return qs


class AuthoredCommentsFilter(admin.SimpleListFilter):
    title = "Authored Comments"
    parameter_name = "authored_comments"

    def lookups(self, request, model_admin):
        return [("0", "No Comments"), ("1+", "Has Comments")]

    def queryset(self, request, qs):
        qs = qs.annotate(
            authored_comments_count=SubqueryAggregate("comment", aggregate=Count)
        )

        if self.value() == "0":
            return qs.filter(authored_comments_count=0)
        if self.value() == "1+":
            return qs.filter(authored_comments_count__gt=0)

        return qs


class ForecastedFilter(admin.SimpleListFilter):
    title = "Forecasted"
    parameter_name = "forecasted"

    def lookups(self, request, model_admin):
        return [("Yes", "Has Forecasted"), ("No", "Has Not Forecasted")]

    def queryset(self, request, queryset):
        if self.value() == "Yes":
            return queryset.filter(forecasted=True)
        if self.value() == "No":
            return queryset.filter(forecasted=False)
        return queryset


class BioLengthFilter(admin.SimpleListFilter):
    title = "Bio Length"
    parameter_name = "bio_length"

    def lookups(self, request, model_admin):
        return [("0", "No Bio"), ("1+", "Has Bio")]

    def queryset(self, request, queryset):
        if self.value() == "0":
            return queryset.filter(Q(bio__isnull=True) | Q(bio=""))
        if self.value() == "1+":
            return queryset.exclude(Q(bio__isnull=True) | Q(bio=""))
        return queryset


class ProFilter(admin.SimpleListFilter):
    title = "Pro Users"
    parameter_name = "pro_users"

    def lookups(self, request, model_admin):
        return [
            ("No", "Not Pro"),
            ("Current", "Is Current Pro"),
            ("AllTime", "Has Ever Been Pro"),
        ]

    def queryset(self, request, queryset):
        if self.value() == "No":
            return queryset.filter(metadata__pro_details__isnull=True)
        if self.value() == "Current":
            return queryset.filter(metadata__pro_details__is_current_pro=True)
        if self.value() == "AllTime":
            return queryset.filter(metadata__pro_details__isnull=False)
        return queryset


class BotFilter(admin.SimpleListFilter):
    title = "Bot Users"
    parameter_name = "bot_users"

    def lookups(self, request, model_admin):
        return [
            ("No", "Not Bot"),
            ("Bot", "Is Bot"),
            ("Metac Bot", "Is Metac Bot"),
            ("Benchmark Metac Bot", "Is Benchmark Metac Bot"),
        ]

    def queryset(self, request, queryset):
        if self.value() == "No":
            return queryset.filter(is_bot=False)
        if self.value() == "Bot":
            return queryset.filter(is_bot=True)
        if self.value() == "Metac Bot":
            return queryset.filter(metadata__bot_details__metac_bot=True)
        if self.value() == "Benchmark Metac Bot":
            return queryset.filter(
                metadata__bot_details__metac_bot=True,
                metadata__bot_details__display_in_leaderboard=True,
            )
        return queryset


class ProjectUserPermissionInline(admin.TabularInline):
    model = ProjectUserPermission
    extra = 0
    fields = ["project", "permission"]
    readonly_fields = ["project"]
    autocomplete_fields = ["project"]
    show_change_link = True
    verbose_name = "Project Permission"
    verbose_name_plural = "Project Permissions"

    def has_add_permission(self, request, obj=None):
        return False


class BotInline(admin.TabularInline):
    model = User
    fk_name = "bot_owner"
    fields = [
        "username",
        "email",
        "is_active",
        "is_primary_bot",
        "allow_public_comments",
    ]
    readonly_fields = ["username", "email", "is_active", "is_bot"]
    extra = 0
    show_change_link = True
    verbose_name = "Owned Bot"
    verbose_name_plural = "Owned Bots"
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = [
        "username",
        "id",
        "email",
        "is_active",
        "is_spam",
        "is_bot",
        "is_primary_bot",
        "exclude_from_aggregations",
        "allow_public_comments",
        "bot_owner",
        "duration_joined_to_last_login",
        "authored_posts",
        "duration_before_first_post",
        "forecasted",
        "duration_to_last_forecast",
        "authored_comments",
        "bio_length",
    ]
    can_delete = False
    actions = [
        "mark_selected_as_spam",
        "soft_delete_selected",
        "clean_user_data_deletion",
        "run_profile_spam_detection_on_selected",
        "generate_password_reset_links",
        "revoke_all_sessions",
    ]
    search_fields = ["username", "email", "pk"]
    list_filter = [
        "is_active",
        "is_spam",
        "exclude_from_aggregations",
        "date_joined",
        LastLoginFilter,
        AuthoredPostsFilter,
        AuthoredCommentsFilter,
        ForecastedFilter,
        BioLengthFilter,
        ProFilter,
        BotFilter,
        AutocompleteFilterFactory("Bot Owner", "bot_owner"),
    ]
    readonly_fields = [
        "view_comments",
        "view_forecasts",
        "privatize_comments",
        "old_usernames",
        "auth_revoked_at",
        "email_changed_at",
    ]
    autocomplete_fields = ["bot_owner"]
    inlines = [BotInline, ProjectUserPermissionInline]

    class Media:
        js = ["admin/js/confirm_post.js"]

    def get_inlines(self, request, obj):
        if not obj or obj.is_bot:
            return [ProjectUserPermissionInline]
        return super().get_inlines(request, obj)

    def get_actions(self, request):
        actions = super().get_actions(request)
        if "delete_selected" in actions:
            del actions["delete_selected"]
        if not request.user.is_superuser and "generate_password_reset_links" in actions:
            del actions["generate_password_reset_links"]
        return actions

    def get_queryset(self, request):
        qs = super().get_queryset(request)
        qs = qs.annotate(
            authored_posts_count=SubqueryAggregate("posts", aggregate=Count),
            authored_comments_count=SubqueryAggregate("comment", aggregate=Count),
            forecasted=Exists(Forecast.all_objects.filter(author=OuterRef("pk"))),
        )
        return qs

    def authored_posts(self, obj):
        count = getattr(obj, "authored_posts_count", 0)
        if count == 0:
            return "0"
        url = reverse("admin:posts_post_changelist") + "?" + f"author_id={obj.id}"
        return format_html('<a href="{}">{} Posts</a>', url, count)

    authored_posts.admin_order_field = "authored_posts_count"
    authored_posts.short_description = "Posts"

    def duration_joined_to_last_login(self, obj):
        if obj.last_login:
            return obj.last_login - obj.date_joined
        return None

    def duration_before_first_post(self, obj):
        posts = obj.posts.order_by("created_at")
        if posts.exists():
            return posts.first().created_at - obj.date_joined
        return None

    duration_before_first_post.short_description = "Time to First Post"

    def forecasted(self, obj):
        return getattr(obj, "forecasted", False)

    forecasted.boolean = True  # Display as a boolean icon in admin

    def duration_to_last_forecast(self, obj):
        if not getattr(obj, "forecasted", False):
            return None
        forecasts = Forecast.all_objects.filter(author=obj).order_by("-start_time")
        if forecasts.exists():
            return forecasts.first().start_time - obj.date_joined
        return None

    duration_to_last_forecast.short_description = "Time to Last Forecast"

    def authored_comments(self, obj):
        return getattr(obj, "authored_comments_count", 0)

    authored_comments.short_description = "Comments"

    def view_comments(self, obj):
        url = reverse("admin:comments_comment_changelist") + f"?author={obj.id}"
        return format_html('<a href="{}">View Comments</a>', url)

    def view_forecasts(self, obj):
        url = (
            reverse("admin:questions_forecast_changelist")
            + f"?author={obj.id}&spam_authors=include"
        )
        return format_html('<a href="{}">View Forecasts</a>', url)

    def bio_length(self, obj):
        return len(obj.bio) if obj.bio else 0

    def mark_selected_as_spam(self, request, queryset: QuerySet[User]):
        for user in queryset:
            mark_user_as_spam(user)

    def soft_delete_selected(self, request, queryset: QuerySet[User]):
        for user in queryset:
            soft_delete_user(user)

    def clean_user_data_deletion(self, request, queryset: QuerySet[User]):
        for user in queryset:
            clean_user_data_delete(user)

    clean_user_data_deletion.short_description = (
        "One click Personal Data deletion (GDPR compliant)"
    )

    def run_profile_spam_detection_on_selected(self, request, queryset: QuerySet[User]):
        flagged = deactivated = 0
        for user in queryset:
            spam_confidence, reason = check_profile_data_for_spam(
                user=user,
                bio=user.bio,
                website=user.website,
            )
            if spam_confidence >= PROFILE_SPAM_REPORT_THRESHOLD:
                flagged += 1
            # same bands as a profile update, minus the staff email
            if handle_profile_spam(
                user,
                {"bio": user.bio, "website": user.website},
                spam_confidence,
                reason,
                notify_admins=False,
            ):
                deactivated += 1
        self.message_user(
            request,
            f"{flagged} flagged as suspected spam (see User spam activities), "
            f"{deactivated} of them deactivated.",
        )

    def revoke_all_sessions(self, request, queryset: QuerySet[User]):
        for user in queryset:
            revoke_all_user_tokens(user)

        LogEntry.objects.log_actions(
            user_id=request.user.id,
            queryset=queryset,
            action_flag=CHANGE,
            change_message="Revoked all sessions.",
        )
        self.message_user(
            request, f"Revoked all sessions for {queryset.count()} user(s)."
        )

    revoke_all_sessions.short_description = "Revoke all sessions (log out everywhere)"

    def generate_password_reset_links(self, request, queryset: QuerySet[User]):
        if not request.user.is_superuser:
            self.message_user(
                request,
                "Only superusers may generate password reset links.",
                level=messages.ERROR,
            )
            return

        for user in queryset:
            link = generate_password_reset_link(user)

            LogEntry.objects.log_actions(
                user_id=request.user.id,
                queryset=[user],
                action_flag=CHANGE,
                change_message="Generated Password reset link.",
                single_object=True,
            )

            self.message_user(
                request,
                format_html(
                    "Password Reset link for <strong>{}</strong>:<br />"
                    "<code style='user-select:all;background:#f4f4f4;padding:2px 4px;"
                    "word-break:break-all;'>{}</code>",
                    user.username,
                    link,
                ),
                level=messages.INFO,
            )

    generate_password_reset_links.short_description = "Generate password reset link"

    def get_urls(self):
        return [
            path(
                "<int:user_id>/privatize-comments/",
                require_POST(self.admin_site.admin_view(self.privatize_comments_view)),
                name="privatize-user-comments",
            ),
            *super().get_urls(),
        ]

    def privatize_comments_view(self, request, user_id: int):
        bot = get_object_or_404(User, pk=user_id, is_bot=True)
        if not self.has_change_permission(request, bot):
            raise PermissionDenied

        count = privatize_user_comments(bot)
        self.log_change(request, bot, f"Privatized {count} comment(s).")
        self.message_user(request, f"Privatized {count} comment(s) for {bot.username}.")
        return redirect("admin:users_user_change", bot.pk)

    def privatize_comments(self, obj):
        if not obj.pk or not obj.is_bot:
            return "-"
        return format_html(
            '<button type="button" class="button" data-post-url="{}" data-confirm="{}" '
            'style="background:#ba2121;color:#fff;padding:5px 10px;border-radius:4px;">'
            "Privatize comments</button>",
            reverse("admin:privatize-user-comments", args=[obj.pk]),
            f"Privatize all eligible comments for {obj.username}? Comments with "
            "replies from other users will be skipped. This cannot be undone.",
        )

    def get_fields(self, request, obj=None):
        fields = list(super().get_fields(request, obj))
        for field in ["metadata"]:
            if field in fields:
                fields.remove(field)
            fields.append(field)
        for field in ["view_forecasts", "view_comments"]:
            if field in fields:
                fields.remove(field)
            if obj:
                fields.insert(0, field)
        return fields

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        formfield = super().formfield_for_dbfield(db_field, request, **kwargs)
        if db_field.name == "metadata" and formfield:
            formfield.help_text = format_html(
                "{}{}",
                formfield.help_text or "",
                format_html(
                    '<details style="margin-top:0;"><summary>Show metadata example</summary>'
                    '<pre style="margin-top:0;">{}</pre></details>',
                    json.dumps(
                        json.loads(
                            '{"max_bots":10,'
                            '"pro_details":{"is_current_pro":true,"pro_start_date":"2024-12-01","pro_end_date":null},'
                            '"bot_details":{"metac_bot":true,"include_in_calculations":true,"display_in_leaderboard":true,"display_name":"OpenAI 4o","base_models":[{"name":"OpenAI 4o","model_release_date":"2024-05","estimated_cost_per_question":1.3}],"research_models":[{"name":"AskNews Research v1","model_release_date":"2024-05","estimated_cost_per_question":null}],"scaffolding":{"pipeline":"metac-bot-latest","notes":"Runs base model, then research follow-up if confidence < 0.7."}},'
                            '"signup_details":{"method":"email_link","action_type":"post_vote"}}'
                        ),
                        indent=2,
                    ),
                ),
            )
        return formfield


@admin.register(UserCampaignRegistration)
class UserCampaignRegistrationAdmin(admin.ModelAdmin):
    list_display = ["user", "key", "details"]
    readonly_fields = ["user", "key"]
    search_fields = ["user__username", "user__email"]


@admin.register(UserSpamActivity)
class UserSpamActivityAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "content_type",
        "content_link",
        "confidence",
        "confidence_value",
        "reason",
        "content_id",
    ]
    readonly_fields = [
        "user",
        "content_type",
        "content_id",
        "confidence",
        "reason",
        "text",
        "confidence_value",
        "content_link",
    ]
    search_fields = ["user__username", "user__id", "user__email"]
    list_filter = [AutocompleteFilterFactory("User", "user")]

    def content_link(self, obj):
        match obj.content_type:
            case UserSpamActivity.SpamContentType.COMMENT:
                url = f"/admin/comments/comment/{obj.content_id}/change/"
            case UserSpamActivity.SpamContentType.QUESTION:
                url = f"/admin/posts/post/{obj.content_id}/change/"
            case UserSpamActivity.SpamContentType.NOTEBOOK:
                url = f"/admin/posts/notebook/{obj.content_id}/change/"
            case UserSpamActivity.SpamContentType.PROFILE:
                url = f"/admin/users/user/{obj.content_id}/change/"
            case _:
                url = None

        return format_html('<a href="{}">View</a>', url)

    content_link.short_description = "Content link"

    def confidence_value(self, obj):
        return (
            f"{'high' if obj.confidence > CONFIDENCE_THRESHOLD else 'low (suspicious)'}"
        )

    confidence_value.admin_order_field = "confidence"
    confidence_value.short_description = "Confidence"
