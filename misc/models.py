from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.fields.files import ImageFieldFile
from django.utils.html import strip_tags
from pgvector.django import VectorField

from posts.models import Post
from projects.models import Project
from users.constants import ApiAccessTier
from users.models import User
from utils.db_backend import DeferredByDefaultMixin, deferred_by_default
from utils.models import TimeStampedModel


class ITNArticle(DeferredByDefaultMixin, TimeStampedModel):
    aid = models.BigIntegerField(unique=True)
    title = models.CharField()
    text = models.CharField()
    url = models.CharField()
    img_url = models.CharField(default="")
    favicon_url = models.CharField(default="")
    media_name = models.CharField(default="")
    media_label = models.CharField(default="")

    embedding_vector = deferred_by_default(
        VectorField(
            help_text="Vector embeddings of the ITN Article content",
            null=True,
            blank=True,
        )
    )
    is_removed = models.BooleanField(default=False)

    # Id of the near-duplicate cluster this article belongs to (the id of the
    # cluster's representative article). Articles covering the same story share a
    # cluster so that repeated coverage counts only once towards news hotness.
    cluster_id = models.BigIntegerField(null=True, blank=True, db_index=True)

    class Meta:
        verbose_name_plural = "ITN articles"


class PostArticleQuerySet(models.QuerySet):
    def annotate_article_post_count(self):
        """Annotate each match with the number of distinct posts its article is
        matched to, shadowing PostArticle.article_post_count's default.

        Counts the article's matches in full: callers narrow which matches they
        *score*, not which ones make an article broad.
        """
        return self.annotate(
            article_post_count=models.Count(
                "article__postarticle__post_id", distinct=True
            )
        )


class PostArticle(TimeStampedModel):
    article = models.ForeignKey(ITNArticle, on_delete=models.CASCADE)
    post = models.ForeignKey(Post, on_delete=models.CASCADE)
    distance = models.FloatField(null=False, db_index=True)

    objects = PostArticleQuerySet.as_manager()

    # Number of distinct posts the article is matched to
    article_post_count: int = 0

    class Meta:
        constraints = [
            models.UniqueConstraint(
                name="post_article_unique", fields=["article_id", "post_id"]
            ),
        ]


class Bulletin(TimeStampedModel):
    bulletin_start = models.DateTimeField()
    bulletin_end = models.DateTimeField()
    text = models.TextField()

    def __str__(self):
        plain_text = strip_tags(self.text)
        return plain_text[:150] + "..." if len(plain_text) > 150 else plain_text


class BulletinViewedBy(TimeStampedModel):
    bulletin = models.ForeignKey(Bulletin, on_delete=models.CASCADE)
    user = models.ForeignKey(User, on_delete=models.CASCADE)


class UserDataAccess(TimeStampedModel):
    """Grants users permission to unlock project-specific API access and user-level data"""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="data_accesses"
    )
    project = models.ForeignKey(
        Project,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="data_accesses",
        help_text="Optional. Scopes this entry to a specific project. "
        "If neither project nor post is set while `view_user_data` is True, this entry "
        "will apply globally with respect to viewing user data. "
        "The API access tier will apply to this project if it exceeds the user's "
        "base tier. If neither project nor post is set, the api_access_tier will be "
        "taken from the User's base tier.",
    )
    post = models.ForeignKey(
        Post,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="data_accesses",
        help_text="Optional. Scopes this entry to a specific post. "
        "The API access tier will apply to this post if it exceeds the user's "
        "base tier. If neither project nor post is set, the entry applies globally.",
    )

    api_access_tier = models.CharField(
        max_length=32,
        choices=ApiAccessTier.choices,
        default=ApiAccessTier.RESTRICTED,
        help_text="Indicates the API access tier relevant to this data access entry.",
    )
    view_user_data = models.BooleanField(
        default=False,
        help_text="If True, the user can view user-level data (e.g., download datasets "
        "with user-level information included). If False, the user can only access "
        "aggregated data or anonymized user-level data.",
    )
    view_deanonymized_data = models.BooleanField(
        default=False,
        help_text="If False, all downloaded data will be anonymized.",
    )
    notes = models.TextField(
        null=True,
        blank=True,
        help_text="Optional notes about the data access grant, e.g., reason for access. "
        "Please note any specific conditions.",
    )

    class Meta:
        unique_together = [("user", "project", "post")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(project__isnull=True) | models.Q(post__isnull=True),
                name="userdataaccess_project_or_post_not_both",
            )
        ]


def default_ad_tile_placements() -> list[str]:
    return [
        AdTile.Placements.QUESTIONS_FEED.value,
        AdTile.Placements.QUESTION_SIDEBAR.value,
    ]


class AdTile(TimeStampedModel):
    class Placements(models.TextChoices):
        QUESTIONS_FEED = "questions_feed"
        QUESTION_SIDEBAR = "question_sidebar"
        NEWS_FEED = "news_feed"

    title = models.CharField(
        max_length=200,
        blank=True,
        default="",
        help_text="Required unless a Project is selected (its name is used instead).",
    )
    description = models.TextField(blank=True, default="")
    image = models.ImageField(null=True, blank=True)
    cta_text = models.CharField(
        max_length=100,
        blank=True,
        default="",
        help_text="Call-to-action button label. If blank, no CTA button is rendered.",
    )
    url = models.CharField(
        blank=True,
        default="",
        help_text="Destination URL. Required unless a Project is selected (its link is used).",
    )

    project = models.ForeignKey(
        Project,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="ad_tiles",
        help_text=(
            "Optional. Provides default title/image and de-duplicates against the "
            "auto-generated feed tile for the same project."
        ),
    )

    target_post = models.ForeignKey(
        Post,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="targeted_ad_tiles",
        help_text=(
            "Optional. Show this tile only in the sidebar of this question, "
            "ahead of untargeted tiles."
        ),
    )
    target_project = models.ForeignKey(
        Project,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="targeted_ad_tiles",
        help_text=(
            "Optional. Show this tile only in the sidebar of questions in this "
            "project, ahead of untargeted tiles."
        ),
    )

    is_active = models.BooleanField(
        default=True, help_text="Master on/off switch, independent of the schedule."
    )
    publish_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Optional scheduled start. Blank = immediately.",
    )
    expires_at = models.DateTimeField(
        null=True, blank=True, help_text="Optional auto-hide time. Blank = never."
    )

    order = models.PositiveIntegerField(
        default=0, help_text="Lower numbers are served first."
    )
    exposure_rate = models.PositiveSmallIntegerField(
        default=100,
        validators=[MinValueValidator(1), MaxValueValidator(100)],
        help_text="1-100. Percentage chance of being shown (rolled on the frontend).",
    )
    placements = ArrayField(
        models.CharField(max_length=32, choices=Placements.choices),
        default=default_ad_tile_placements,
        help_text="Surfaces this tile may appear on. At least one is required.",
    )

    class Meta:
        ordering = ("order", "-created_at")

    def __str__(self):
        return self.display_title or self.url

    @property
    def display_title(self) -> str:
        return self.title or (self.project.name if self.project_id else "")

    @property
    def display_image(self) -> ImageFieldFile | None:
        if self.image:
            return self.image
        return self.project.header_image if self.project_id else None


class SidebarItem(TimeStampedModel):
    class SectionTypes(models.TextChoices):
        HOT_TOPICS = "hot_topics"
        # Legacy for the question feed sidebar. Feed categories now come from
        # /projects/categories/ and frontend consumers should ignore this value.
        HOT_CATEGORIES = "hot_categories"

    name = models.CharField(
        max_length=200,
        default="",
        blank=True,
        help_text=(
            "Display label for the sidebar item. "
            "For URL items, this must be set. "
            "For Post or Project items, it overrides the default title if provided."
        ),
    )

    emoji = models.CharField(
        max_length=10,
        default="",
        blank=True,
        help_text="Optional emoji or icon to display alongside the item name.",
    )

    section = models.CharField(
        max_length=32,
        choices=SectionTypes.choices,
        default="",
        blank=True,
        help_text=(
            "Assign the item to a sidebar section. "
            "If left blank, the item appears above all defined sections."
        ),
    )

    url = models.CharField(
        default="",
        blank=True,
        help_text=(
            "Optional full or relative URL. "
            "If set, the item links to this URL instead of a Post or Project."
        ),
    )

    post = models.ForeignKey(
        Post,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        help_text="Optional. If provided, the item links to the specified Post.",
    )

    project = models.ForeignKey(
        Project,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        help_text="Optional. If provided, the item links to the specified Project.",
    )

    order = models.PositiveIntegerField(
        default=0,
        help_text=(
            "Determines the display order within its section. "
            "Lower numbers appear first."
        ),
    )

    class Meta:
        ordering = ("section", "order", "created_at")

    @property
    def display_name(self):
        names = [
            self.name,
            getattr(self.post, "title", None),
            getattr(self.project, "name", None),
        ]
        name = next((x for x in names if x), "")
        emoji = self.emoji or getattr(self.project, "emoji", None)

        return " ".join(filter(None, [emoji, name]))

    def __str__(self):
        return self.display_name
