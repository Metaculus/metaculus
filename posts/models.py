from datetime import timedelta
from itertools import chain

from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models
from django.db.models import (
    Sum,
    Subquery,
    OuterRef,
    Q,
    F,
    Max,
    Min,
    Prefetch,
    QuerySet,
    FilteredRelation,
    Exists,
    Value,
)
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from pgvector.django import VectorField

from projects.models import Project
from projects.permissions import ObjectPermission
from questions.models import (
    Question,
    Conditional,
    GroupOfQuestions,
    Forecast,
)
from questions.types import SHADOW_AGGREGATION_METHODS
from scoring.models import Score, ArchivedScore
from users.models import User
from utils.db_backend import DeferredByDefaultMixin, deferred_by_default
from utils.models import TimeStampedModel, TranslatedModel


def projects_q(p: list[Project] | Project) -> Q:
    if isinstance(p, Project):
        p = [p]

    return Q(default_project__in=p) | Exists(
        Post.projects.through.objects.filter(post_id=OuterRef("pk"), project__in=p)
    )


class PostQuerySet(models.QuerySet):
    def prefetch_user_forecasts(self, user_id: int):
        question_relations = [
            "question",
            "conditional__question_yes",
            "conditional__question_no",
            "conditional__condition_child",
            "conditional__condition",
            "group_of_questions__questions",
        ]

        prefetches = []

        for rel in question_relations:
            prefetches += [
                Prefetch(
                    f"{rel}__user_forecasts",
                    # only retrieve forecasts that were made before question close
                    queryset=Forecast.objects.filter(author_id=user_id)
                    .annotate(actual_close_time=F("question__actual_close_time"))
                    .filter(
                        Q(actual_close_time__isnull=True)
                        | Q(start_time__lte=F("actual_close_time"))
                    )
                    .order_by("start_time"),
                    to_attr="request_user_forecasts",
                ),
                Prefetch(
                    f"{rel}__scores",
                    queryset=Score.objects.filter(user_id=user_id),
                    to_attr="user_scores",
                ),
                Prefetch(
                    f"{rel}__archived_scores",
                    queryset=ArchivedScore.objects.filter(user_id=user_id),
                    to_attr="user_archived_scores",
                ),
            ]

        return self.prefetch_related(*prefetches)

    def prefetch_questions(self, with_condition_posts: bool = False):
        conditionals = Conditional.objects.select_related(
            "condition", "condition_child", "question_yes", "question_no"
        )

        if with_condition_posts:
            conditionals = conditionals.select_related(
                "condition__post", "condition_child__post"
            )

        return self.select_related("question").prefetch_related(
            # Must precede every other conditional__* lookup
            Prefetch("conditional", queryset=conditionals),
            # Group Of Questions
            "group_of_questions__questions__group",
        )

    def prefetch_questions_scores(
        self, include_shadow_aggregations: bool = False, empty: bool = False
    ):
        """Prefetches the questions' scores for their default aggregation method,
        and for the shadow aggregation methods if `include_shadow_aggregations`
        (staff only, so the question page can show either).
        `empty` caches no scores without a query, so serializers skip them."""
        scores_filter = Q(aggregation_method=F("question__default_aggregation_method"))
        if include_shadow_aggregations:
            scores_filter |= Q(aggregation_method__in=SHADOW_AGGREGATION_METHODS)
        scores = Score.objects.none() if empty else Score.objects.all()
        question_relations = [
            "question",
            "conditional__question_yes",
            "conditional__question_no",
            "group_of_questions__questions",
        ]
        if empty:
            # Conditional serialization also reads these questions' scores, which
            # the default path loads lazily
            question_relations += [
                "conditional__condition",
                "conditional__condition_child",
            ]

        return self.prefetch_related(
            *chain.from_iterable(
                [
                    [
                        Prefetch(
                            f"{rel}__scores",
                            scores.filter(scores_filter),
                        ),
                        Prefetch(
                            f"{rel}__archived_scores",
                            scores.filter(
                                aggregation_method=F(
                                    "question__default_aggregation_method"
                                )
                            ),
                        ),
                    ]
                    for rel in question_relations
                ]
            )
        )

    def prefetch_user_subscriptions(self, user: User):
        return self.prefetch_related(
            Prefetch(
                "subscriptions",
                queryset=PostSubscription.objects.filter(user=user).order_by(
                    "-created_at"
                ),
                to_attr="user_subscriptions",
            )
        )

    def prefetch_user_snapshots(self, user: User):
        return self.prefetch_related(
            Prefetch(
                "snapshots",
                queryset=PostUserSnapshot.objects.filter(user=user),
                to_attr="user_snapshots",
            )
        )

    def annotate_user_last_forecasts_date(self, author_id: int):
        """
        Annotate last forecast date for user
        """
        last_forecast_date_subquery = PostUserSnapshot.objects.filter(
            user_id=author_id, post_id=OuterRef("pk")
        ).values("last_forecast_date")[:1]

        return self.annotate(
            user_last_forecasts_date=Coalesce(
                Subquery(last_forecast_date_subquery), Value(None)
            )
        )

    def filter_user_has_not_forecasted(self, author_id: int):
        """
        Filter to posts where user has NOT forecasted.
        Uses NOT EXISTS which is more efficient than annotate + filter IS NULL.
        """
        return self.filter(
            ~Exists(
                PostUserSnapshot.objects.filter(
                    user_id=author_id,
                    post_id=OuterRef("pk"),
                    last_forecast_date__isnull=False,
                )
            )
        )

    def filter_user_has_forecasted(self, author_id: int):
        """
        Filter to posts where user HAS forecasted.
        Uses EXISTS which is more efficient than annotate + filter IS NOT NULL.
        """
        return self.filter(
            Exists(
                PostUserSnapshot.objects.filter(
                    user_id=author_id,
                    post_id=OuterRef("pk"),
                    last_forecast_date__isnull=False,
                )
            )
        )

    def filter_user_has_commented(self, author_id: int):
        """
        Filter to posts where user has commented.
        Uses EXISTS which is more efficient than annotate + filter IS NOT NULL.
        """
        # Local import: comments.models imports Post
        from comments.models import Comment

        return self.filter(
            Exists(
                Comment.objects.filter(
                    on_post_id=OuterRef("pk"),
                    author_id=author_id,
                    is_soft_deleted=False,
                )
            )
        )

    def annotate_has_active_forecast(self, author_id: int):
        """
        Annotates if user has active forecast for post
        """
        return self.annotate(
            has_active_forecast=Exists(
                Forecast.objects.filter(
                    Q(end_time__isnull=True) | Q(end_time__gt=timezone.now()),
                    post_id=OuterRef("pk"),
                    author_id=author_id,
                )
            )
        )

    def annotate_next_withdraw_time(self, author_id: int):
        """
        Annotates with the earliest upcoming forecast end_time for the user on this post
        """
        next_withdraw_time_subquery = (
            Forecast.objects.filter(
                post_id=OuterRef("pk"),
                author_id=author_id,
                end_time__gt=timezone.now(),
            )
            .order_by("end_time")
            .values("end_time")[:1]
        )

        return self.annotate(
            user_next_withdraw_time=Subquery(next_withdraw_time_subquery)
        )

    def annotate_user_is_following(self, user: User):
        """
        Annotate with a boolean flag representing whether the user
        is following the respective posts.
        """
        subscription_exists_subquery = PostSubscription.objects.filter(
            post=OuterRef("pk"), user=user, is_global=False
        )

        return self.annotate(
            user_is_following=Coalesce(
                Exists(subscription_exists_subquery), Value(False)
            )
        )

    def annotate_unread_comment_count(self, user_id: int):
        """
        Annotate last forecast date for user on predicted questions
        """

        return self.filter(snapshots__user_id=user_id).annotate(
            unread_comment_count=F("comment_count") - F("snapshots__comments_count"),
        )

    def annotate_score(self, user_id: int, desc=True):
        subquery = (
            Score.objects.filter(user_id=user_id)
            .filter(
                Q(question__post=OuterRef("pk"))
                | Q(question__group__post=OuterRef("pk"))
                | Q(question__conditional_yes__post=OuterRef("pk"))
                | Q(question__conditional_no__post=OuterRef("pk"))
            )
            .values("score")
            .annotate(agg_score=Max("score") if desc else Min("score"))
            .values("agg_score")
        )[:1]

        return self.annotate(score=subquery)

    def annotate_user_vote(self, user: User):
        """
        Annotates queryset with the user's vote option
        """

        return self.annotate(
            user_vote=Subquery(
                Vote.objects.filter(user=user, post=OuterRef("pk")).values("direction")[
                    :1
                ]
            ),
        )

    def annotate_divergence(self, user_id: int):
        return self.filter(snapshots__user_id=user_id).annotate(
            divergence=F("snapshots__divergence")
        )

    #
    # Permissions
    #
    def annotate_user_permission(self, user: User = None):
        user_id = user.id if user else None

        # Annotate with user-specific permission or project's default permission
        qs = self.annotate(
            _user_permission_override=FilteredRelation(
                "default_project__projectuserpermission",
                condition=Q(default_project__projectuserpermission__user_id=user_id),
            ),
            _user_permission=models.Case(
                # Superusers automatically get admin permission for all posts except personal projects
                *(
                    [
                        models.When(
                            ~Q(
                                default_project__type=Project.ProjectTypes.PERSONAL_PROJECT
                            ),
                            then=models.Value(ObjectPermission.ADMIN),
                        )
                    ]
                    if user and user.is_superuser
                    else []
                ),
                # Otherwise, proceed on permissions lookup
                models.When(
                    Q(
                        default_project__created_by_id__isnull=False,
                        default_project__created_by_id=user_id,
                    ),
                    then=models.Value(ObjectPermission.ADMIN),
                ),
                default=Coalesce(
                    F("_user_permission_override__permission"),
                    F("default_project__default_permission"),
                ),
                output_field=models.CharField(),
            ),
        )

        # Exclude posts user doesn't have access to
        qs = qs.filter(
            Q(Q(author_id=user_id) & ~Q(curation_status=Post.CurationStatus.DELETED))
            # Admins are allowed to see all posts
            | Q(_user_permission=ObjectPermission.ADMIN)
            # Curators have more strict permissions
            | Q(
                Q(_user_permission=ObjectPermission.CURATOR)
                &
                # Curators should have access to all posts except deleted ones
                ~Q(curation_status=Post.CurationStatus.DELETED)
            )
            | (
                Q(_user_permission__isnull=False)
                & (
                    (
                        Q(default_project__type=Project.ProjectTypes.SITE_MAIN)
                        & Q(curation_status=Post.CurationStatus.PENDING)
                    )
                    | Q(
                        curation_status=Post.CurationStatus.APPROVED,
                        published_at__lte=timezone.now(),
                    )
                )
            )
        )

        qs = qs.annotate(
            user_permission=models.Case(
                # Admin/Curator is more important than Creator
                models.When(
                    Q(
                        _user_permission__in=[
                            ObjectPermission.ADMIN,
                            ObjectPermission.CURATOR,
                        ]
                    ),
                    then=F("_user_permission"),
                ),
                models.When(
                    author_id=user.id if user else None,
                    then=models.Value(ObjectPermission.CREATOR),
                ),
                default=F("_user_permission"),
                output_field=models.CharField(),
            ),
        )

        return qs

    def filter_permission(
        self, user: User = None, permission: ObjectPermission = ObjectPermission.VIEWER
    ):
        """
        Returns posts visible to the user
        """

        user_id = user.id if user else None

        if permission == ObjectPermission.CREATOR:
            return self.filter(author_id=user_id)

        permissions_lookup = ObjectPermission.get_included_permissions(permission) + [
            ObjectPermission.CREATOR
        ]

        return self.annotate_user_permission(user).filter(
            user_permission__in=permissions_lookup
        )

    def filter_public(self):
        """
        Filter public posts
        """

        return self.filter(default_project__default_permission__isnull=False)

    def get_total_forecasts(self) -> int:
        """
        Sums the stored post counters, because counting the forecasts themselves
        can take minutes
        """

        return self.aggregate(total=Sum("forecasts_count"))["total"] or 0

    def filter_private(self):
        """
        Filter private posts
        """

        return self.filter(default_project__default_permission__isnull=True)

    def filter_personal(self):
        """
        Filter posts that live in a user's Personal Project
        """

        return self.filter(default_project__type=Project.ProjectTypes.PERSONAL_PROJECT)

    def filter_published(self):
        """
        Filter approved published posts
        """

        return self.filter(
            published_at__lte=timezone.now(),
            curation_status=Post.CurationStatus.APPROVED,
        )

    def filter_active(self):
        """
        Filter active posts
        """

        return (
            self.filter_published()
            .filter(open_time__lte=timezone.now())
            .filter(
                (
                    Q(actual_close_time__isnull=True)
                    | Q(actual_close_time__gte=timezone.now())
                )
                & Q(resolved=False)
            )
        )

    def filter_projects(self, p: list[Project] | Project):
        return self.filter(projects_q(p))

    def filter_for_main_feed(self):
        """
        Returns posts with projects that are visible in main feed
        """

        return self.filter(
            Q(default_project__visibility=Project.Visibility.NORMAL)
            | Exists(
                Post.projects.through.objects.filter(
                    post_id=OuterRef("pk"),
                    project__visibility=Project.Visibility.NORMAL,
                )
            )
        )

    def filter_questions(self):
        """
        Filter by question post type
        """

        return self.filter(
            Q(question_id__isnull=False)
            | Q(conditional_id__isnull=False)
            | Q(group_of_questions_id__isnull=False)
        )


PostManager = models.Manager.from_queryset(PostQuerySet)


class Notebook(TranslatedModel):
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    edited_at = models.DateTimeField(editable=False, null=True)

    markdown = models.TextField()
    image_url = models.ImageField(null=True, blank=True, upload_to="user_uploaded")
    feed_tile_summary = models.TextField(
        blank=True, default="", help_text="Summary text displayed on feed tiles"
    )

    def __str__(self):
        return f"Notebook for {self.post} by {self.post.author}"


class Post(DeferredByDefaultMixin, TimeStampedModel, TranslatedModel):  # type: ignore
    # typing
    id: int
    votes: QuerySet["Vote"]
    forecasts: QuerySet["Forecast"]
    question_id: int | None
    conditional_id: int | None
    group_of_questions_id: int | None
    default_project_id: int

    # Annotated fields
    user_vote = None
    user_permission: ObjectPermission = None
    user_last_forecasts_date = None
    divergence: int = None
    html_metadata_json: dict[str, str] | None = None
    objects: PostManager = PostManager()

    class CurationStatus(models.TextChoices):
        # Draft, only the creator can see it
        DRAFT = "draft"
        # Pending, only creator and curators can see it, pending a review to be published or rejected
        PENDING = "pending"
        # Rejected, only the creator and curators on the project[s] can see it
        REJECTED = "rejected"
        # APPROVED, all viewers can see it
        APPROVED = "approved"
        # CLOSED, all viewers can see it, no forecasts or other interactions can happen
        DELETED = "deleted"

    class PostStatusChange(models.TextChoices):
        PUBLISHED = "published", _("Upcoming")
        OPEN = "open", _("Open")
        CLOSED = "closed", _("Closed")
        RESOLVED = "resolved", _("Resolved")
        CP_REVEALED = "cp_revealed", _("CP Revealed")

    curation_status = models.CharField(
        max_length=20,
        choices=CurationStatus.choices,
        default=CurationStatus.DRAFT,
        db_index=True,
    )
    curation_status_updated_at = models.DateTimeField(null=True, blank=True)

    title = models.CharField(max_length=2000, blank=True)

    short_title = models.CharField(max_length=2000, default="", blank=True)
    author = models.ForeignKey(
        User, models.CASCADE, related_name="posts"
    )  # are we sure we want this?
    coauthors = models.ManyToManyField(
        User, related_name="coauthored_posts", blank=True
    )

    curated_last_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="approved_questions",
        null=True,
        blank=True,
    )
    published_at = models.DateTimeField(db_index=True, null=True, blank=True)

    # Indicates whether we fired the "post published" (Upcoming) event for
    # tournament / project follower notifications. Publishing is a Post-level
    # lifecycle event, so this guarantees idempotency and ensures adding
    # questions to an already-published post does not re-notify followers.
    published_at_triggered = models.BooleanField(
        default=False, db_index=True, editable=False
    )

    # Fields populated from Child Question objects
    open_time = models.DateTimeField(
        null=True, blank=True, db_index=True, editable=False
    )
    scheduled_close_time = models.DateTimeField(
        null=True, blank=True, db_index=True, editable=False
    )
    actual_close_time = models.DateTimeField(null=True, blank=True, editable=False)
    scheduled_resolve_time = models.DateTimeField(
        null=True, blank=True, db_index=True, editable=False
    )
    actual_resolve_time = models.DateTimeField(
        null=True, blank=True, db_index=True, editable=False
    )
    resolved = models.BooleanField(default=False, editable=False)

    embedding_vector = deferred_by_default(
        VectorField(
            help_text="Vector embeddings of the Post content",
            null=True,
            blank=True,
            editable=False,
        )
    )

    preview_image_generated_at = models.DateTimeField(null=True, blank=True)

    # Whether we should display Post/Notebook on the homepage
    show_on_homepage = models.BooleanField(default=False, db_index=True)
    html_metadata_json = models.JSONField(
        help_text=(
            "Custom JSON for HTML meta tags. Supported fields are: title, description, "
            "image_url, canonical_url.<br>"
            "canonical_url: absolute URL to index instead of this post. "
            "Also disables the automatic noindex on bots-only posts."
        ),
        null=True,
        blank=True,
        default=None,
    )

    @property
    def status(self):
        if self.notebook_id or self.curation_status != Post.CurationStatus.APPROVED:
            return self.curation_status

        if self.resolved:
            return self.PostStatusChange.RESOLVED

        now = timezone.now()

        if not self.open_time or self.open_time > now:
            return self.CurationStatus.APPROVED

        if now < self.scheduled_close_time and (
            not self.actual_close_time or now < self.actual_close_time
        ):
            return self.PostStatusChange.OPEN

        return self.PostStatusChange.CLOSED

    def set_scheduled_close_time(self):
        if self.question:
            self.scheduled_close_time = self.question.scheduled_close_time
        elif self.group_of_questions:
            self.scheduled_close_time = max(
                question.scheduled_close_time
                for question in self.group_of_questions.questions.all()
            )
        elif self.conditional:
            self.scheduled_close_time = min(
                [
                    self.conditional.condition.scheduled_close_time,
                    self.conditional.condition_child.scheduled_close_time,
                ]
            )
        else:
            self.scheduled_close_time = None

    def set_scheduled_resolve_time(self):
        if self.question:
            self.scheduled_resolve_time = self.question.scheduled_resolve_time
        elif self.group_of_questions:
            self.scheduled_resolve_time = max(
                question.scheduled_resolve_time
                for question in self.group_of_questions.questions.all()
            )
        elif self.conditional:
            self.scheduled_resolve_time = max(
                self.conditional.condition_child.scheduled_resolve_time,
                self.conditional.condition.scheduled_resolve_time,
            )
        else:
            self.scheduled_resolve_time = None

    def set_actual_close_time(self):
        if self.question:
            self.actual_close_time = self.question.actual_close_time
        elif self.group_of_questions:
            close_times = [
                question.actual_close_time
                for question in self.group_of_questions.questions.all()
            ]
            if None in close_times:
                self.actual_close_time = None
            else:
                self.actual_close_time = max(close_times)
        elif self.conditional:
            self.actual_close_time = min(
                filter(
                    bool,
                    [
                        self.conditional.condition.actual_close_time,
                        self.conditional.condition_child.actual_close_time,
                    ],
                ),
                default=None,
            )
        else:
            self.actual_close_time = None

    def set_actual_resolve_time(self):
        questions = self.get_questions()
        actual_resolve_time = None

        if questions:
            actual_resolve_times = [q.actual_resolve_time for q in questions]

            if all(actual_resolve_times):
                actual_resolve_time = max(actual_resolve_times)

        self.actual_resolve_time = actual_resolve_time

    def set_resolved(self):
        if self.question:
            if self.question.resolution:
                self.resolved = True
            else:
                self.resolved = False
        elif self.group_of_questions:
            resolutions = [
                question.resolution is not None
                for question in self.group_of_questions.questions.all()
            ]
            self.resolved = resolutions and all(resolutions)
        elif self.conditional:
            self.resolved = (
                self.conditional.condition_child.resolution is not None
                and self.conditional.condition.resolution is not None
            )
        else:
            self.resolved = False

    def set_open_time(self):
        open_time = None

        if self.question_id:
            open_time = self.question.open_time
        elif self.conditional_id:
            open_time = max(
                filter(
                    bool,
                    [
                        self.conditional.condition.open_time,
                        self.conditional.condition_child.open_time,
                        self.conditional.question_yes.open_time,
                        self.conditional.question_no.open_time,
                    ],
                ),
                default=None,
            )

        elif self.group_of_questions_id:
            open_time = min(
                [
                    x.open_time
                    for x in self.group_of_questions.questions.all()
                    if x.open_time
                ],
                default=None,
            )
        elif self.notebook_id:
            open_time = self.published_at

        self.open_time = open_time

    def updated_related_conditionals(self):
        if self.question:
            related_conditionals = [
                *self.question.conditional_conditions.all(),
                *self.question.conditional_children.all(),
            ]
            for conditional in related_conditionals:
                conditional.post.update_pseudo_materialized_fields()

    def update_pseudo_materialized_fields(self):
        self.set_scheduled_close_time()
        self.set_actual_close_time()
        self.set_scheduled_resolve_time()
        self.set_actual_resolve_time()
        self.set_open_time()
        self.set_resolved()
        self.save()
        # Note: No risk of infinite loops since conditionals can't father other conditionals
        self.updated_related_conditionals()

    # Relations
    # TODO: add db constraint to have only one not-null value of these fields
    # Note: related_name="+" disables reverse accessor since Question.post FK is now canonical
    question = models.OneToOneField(
        Question, models.CASCADE, related_name="+", null=True, blank=True
    )
    conditional = models.OneToOneField(
        Conditional, models.CASCADE, related_name="post", null=True, blank=True
    )
    group_of_questions = models.OneToOneField(
        GroupOfQuestions, models.CASCADE, related_name="post", null=True, blank=True
    )

    notebook = models.OneToOneField(
        Notebook, models.CASCADE, related_name="post", null=True, blank=True
    )

    default_project = models.ForeignKey(
        Project, related_name="default_posts", on_delete=models.PROTECT, null=False
    )
    projects = models.ManyToManyField(Project, related_name="posts", blank=True)
    users = models.ManyToManyField(User, through="PostUserSnapshot")

    # Evaluated Fields
    movement = models.FloatField(
        null=True, blank=True, db_index=True
    )  # Jeffrey's Divergence

    hotness = models.FloatField(default=0, editable=False, db_index=True)
    # "In the news" ranking score. Precomputed alongside `hotness` (see
    # posts.services.hotness) so the feed can order by it without an expensive
    # per-request aggregation over matched articles.
    news_hotness = models.FloatField(default=0, editable=False, db_index=True)
    forecasts_count = models.PositiveIntegerField(
        default=0, editable=False, db_index=True
    )
    forecasters_count = models.PositiveIntegerField(default=0, editable=False)
    vote_score = models.IntegerField(default=0, db_index=True, editable=False)
    comment_count = models.PositiveIntegerField(
        default=0, db_index=True, editable=False
    )

    def update_forecasts_count(self):
        """
        Update forecasts count cache
        """

        self.forecasts_count = (
            self.forecasts.filter_within_question_period()
            .exclude(source=Forecast.SourceChoices.AUTOMATIC)
            .count()
        )
        self.save(update_fields=["forecasts_count"])

    def update_forecasters_count(self):
        forecasters = self.get_forecasters()
        questions = self.get_questions()
        if (
            questions and not questions[0].include_bots_in_aggregates
        ):  # assume all questions have the same "include bots" status
            forecasters = forecasters.filter(is_bot=False)
        self.forecasters_count = forecasters.count()
        self.save(update_fields=["forecasters_count"])

    def update_vote_score(self):
        self.vote_score = self.get_votes_score()
        self.save(update_fields=["vote_score"])

        return self.vote_score

    def update_comment_count(self):
        self.comment_count = self.get_comment_count()
        self.save(update_fields=["comment_count"])

        return self.comment_count

    def update_cached_fields(self):
        self.update_forecasts_count()
        self.update_forecasters_count()
        self.update_vote_score()
        self.update_comment_count()

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        is_new = self.pk is None
        super().save(*args, **kwargs)

        # Sync the Question.post FK only when creating a new post
        if is_new:
            self.sync_question_post_fk()

    def sync_question_post_fk(self):
        """Ensure all questions associated with this post have their post FK set."""
        questions_to_update = []

        for q in self.get_questions():
            if q.post_id != self.pk:
                q.post_id = self.pk
                questions_to_update.append(q)

        if questions_to_update:
            Question.objects.bulk_update(questions_to_update, ["post_id"])

    def update_curation_status(self, status: CurationStatus):
        self.curation_status = status
        self.curation_status_updated_at = timezone.now()

        if status == status.APPROVED:
            self.published_at = timezone.now()

    def get_questions(self) -> list[Question]:
        """
        Generate list of questions available for forecasting
        """

        if self.question_id:
            return [self.question]
        if self.group_of_questions_id:
            return self.group_of_questions.questions.all()
        elif self.conditional_id:
            return [self.conditional.question_yes, self.conditional.question_no]
        else:
            return []

    def get_forecasters(self) -> QuerySet["User"]:
        return User.objects.filter(
            Exists(
                Forecast.objects.filter(
                    post=self, author=OuterRef("id")
                ).filter_within_question_period()
            )
        )

    def get_votes_score(self) -> int:
        return self.votes.aggregate(Sum("direction")).get("direction__sum") or 0

    def get_comment_count(self) -> int:
        return self.comments.filter(is_private=False, is_soft_deleted=False).count()

    def get_short_title(self):
        return self.short_title or self.title

    def clean_fields(self, exclude=None):
        """
        Ensure django won't perform boolean check against ndarray produced by pgvector
        """

        if exclude is None:
            exclude = set()

        exclude.add("embedding_vector")

        return super().clean_fields(exclude=exclude)

    def validate_approved_questions_dates(self):
        if self.curation_status != self.CurationStatus.APPROVED:
            return

        errors = [
            error
            for question in self.get_questions()
            if (error := question.get_missing_dates_error())
        ]

        if errors:
            raise ValidationError(errors)

    def is_private(self):
        return self.default_project.default_permission is None

    def get_related_projects(self) -> list[Project]:
        return [self.default_project] + list(self.projects.all())


class PostSubscription(TimeStampedModel):
    # typing
    user_id: int

    class SubscriptionType(models.TextChoices):
        CP_CHANGE = "cp_change"
        NEW_COMMENTS = "new_comments"
        MILESTONE = "milestone"
        STATUS_CHANGE = "status_change"
        SPECIFIC_TIME = "specific_time"

    # Reminders are sent by an hourly job, so they can't repeat more often
    MIN_RECURRENCE_INTERVAL = timedelta(hours=1)
    MAX_RECURRENCE_INTERVAL = timedelta(days=3660)

    user = models.ForeignKey(User, models.CASCADE, related_name="subscriptions")
    post = models.ForeignKey(Post, models.CASCADE, related_name="subscriptions")

    type = models.CharField(choices=SubscriptionType.choices, db_index=True)
    last_sent_at = models.DateTimeField(null=True, db_index=True, blank=True)

    next_trigger_value = models.FloatField(null=True, db_index=True, blank=True)
    next_trigger_datetime = models.DateTimeField(null=True, db_index=True, blank=True)

    # Notification-specific fields
    comments_frequency = models.PositiveSmallIntegerField(null=True, blank=True)
    recurrence_interval = models.DurationField(null=True, blank=True)
    milestone_step = models.FloatField(
        null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(1)]
    )
    # 0. -> 1.
    cp_change_threshold = models.FloatField(null=True, blank=True)

    # Indicate it's a global subscription which was auto-created
    # When user forecasted on the question
    # Or it was manually created by post subscription
    is_global = models.BooleanField(default=False, db_index=True)

    def update_last_sent_at(self):
        self.last_sent_at = timezone.now()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                name="postsubscription_unique_type_user_post",
                fields=["type", "user_id", "post_id", "is_global"],
                condition=~Q(type="specific_time"),
            ),
        ]


class PostUserSnapshot(models.Model):
    user = models.ForeignKey(User, models.CASCADE, related_name="post_snapshots")
    post = models.ForeignKey(Post, models.CASCADE, related_name="snapshots")

    # Comments count in the moment of viewing post by the user
    last_forecast_date = models.DateTimeField(db_index=True, default=None, null=True)
    comments_count = models.IntegerField(default=0)
    viewed_at = models.DateTimeField(db_index=True, default=timezone.now)

    # Evaluated Fields
    divergence = models.FloatField(
        null=True, blank=True, db_index=True
    )  # Jeffrey's Divergence

    private_note = models.TextField(default="", blank=True)
    private_note_updated_at = models.DateTimeField(null=True, blank=True, db_index=True)

    # TODO: these two fields might be necessary for display purposes
    # divergence_total = models.FloatField(null=True, blank=True)
    # divergence_asymmetric = models.FloatField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                name="postusersnapshot_unique_user_post", fields=["user_id", "post_id"]
            )
        ]
        indexes = [
            models.Index(
                fields=["user", "-private_note_updated_at"],
                name="posts_postuser_notes_idx",
                condition=~Q(private_note=""),
            ),
            models.Index(
                fields=["post", "user"],
                name="posts_postuser_forecasted_idx",
                condition=Q(last_forecast_date__isnull=False),
            ),
        ]

    @classmethod
    def update_last_forecast_date(cls, post: Post, user: User):
        now = timezone.now()
        cls.objects.update_or_create(
            user=user,
            post=post,
            defaults={
                "last_forecast_date": now,
            },
            create_defaults={
                "last_forecast_date": now,
                "comments_count": post.get_comment_count(),
                "viewed_at": now,
            },
        )

    @classmethod
    def update_viewed_at(cls, post: Post, user: User):
        return cls.objects.update_or_create(
            user=user,
            post=post,
            defaults={
                "comments_count": post.get_comment_count(),
                "viewed_at": timezone.now(),
            },
        )


class PostActivityBoost(TimeStampedModel):
    user = models.ForeignKey(User, models.CASCADE)
    post = models.ForeignKey(Post, models.CASCADE, related_name="activity_boosts")
    score = models.IntegerField()


class Vote(TimeStampedModel):
    class VoteDirection(models.IntegerChoices):
        UP = 1
        DOWN = -1

    user = models.ForeignKey(User, models.CASCADE, related_name="votes")
    post = models.ForeignKey(Post, models.CASCADE, related_name="votes")
    direction = models.SmallIntegerField(choices=VoteDirection.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                name="votes_unique_user_question", fields=["user_id", "post_id"]
            ),
        ]
