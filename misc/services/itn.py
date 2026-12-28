import logging
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from itertools import batched

import numpy as np
import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from pgvector.django import CosineDistance

from misc.models import ITNArticle, PostArticle
from posts.models import Post
from utils.llm import LLMFeature, chunked_tokens, generate_text_embed_vector

MAX_RELEVANT_DISTANCE = 0.5
# Articles within this cosine distance of each other are treated as covering the
# same story and grouped into one cluster, so repeated coverage of an event does
# not add up multiple times in the news hotness score.
ARTICLE_CLUSTER_MAX_DISTANCE = 0.1
ARTICLE_CLUSTER_CHUNK_SIZE = 500
# API max
ITN_API_PAGE_SIZE = 1000
ITN_API_TIMEOUT_S = 30
ITN_SYNC_OVERLAP = timedelta(hours=1)

logger = logging.getLogger(__name__)

BLOCKED_MEDIAS = [
    # Purpose: russian foreign intelligence agency
    # https://en.wikipedia.org/wiki/New_Eastern_Outlook
    "neweasternoutlook",
    # Purpose: russian foreign intelligence agency
    # https://en.wikipedia.org/wiki/RT_(TV_network)
    "rt",
]


def check_itn_enabled():
    return bool(settings.ITN_API_URL)


def get_itn_max_age():
    """
    Max age of ITN article
    """

    return timezone.now() - timedelta(days=10)


def clear_old_itn_news():
    # Cascades make Django load every doomed row first; skip text and embeddings
    # ITN has a few future-dated articles
    ITNArticle.objects.filter(
        Q(created_at__lt=get_itn_max_age()) | Q(created_at__gt=timezone.now())
    ).only("id").delete()


def fetch_itn_articles(since: datetime) -> Iterator[dict]:
    offset = 0

    while True:
        # Paged by offset: the API's `next` link points at its internal host
        response = requests.get(
            f"{settings.ITN_API_URL}/articles",
            headers={"Authorization": f"Bearer {settings.ITN_API_KEY}"},
            params={
                "since": since.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "order": "asc",
                "limit": ITN_API_PAGE_SIZE,
                "offset": offset,
            },
            timeout=ITN_API_TIMEOUT_S,
        )
        response.raise_for_status()
        data = response.json()

        yield from data["results"]

        if not data["results"] or not data["next"]:
            break

        offset += len(data["results"])


def sync_itn_news():
    articles_count = ITNArticle.objects.count()
    last_fetch_date = (
        ITNArticle.objects.filter(created_at__lte=timezone.now())
        .order_by("-created_at")
        .values_list("created_at", flat=True)
        .first()
    )

    since = get_itn_max_age()
    if last_fetch_date:
        since = max(last_fetch_date - ITN_SYNC_OVERLAP, since)

    for page in batched(fetch_itn_articles(since), ITN_API_PAGE_SIZE):
        ITNArticle.objects.bulk_create(
            [
                ITNArticle(
                    aid=article["id"],
                    title=article["title"],
                    text=article["text"],
                    url=article["url"],
                    img_url=article["image_url"] or "",
                    favicon_url=article["media"]["favicon_url"] or "",
                    created_at=datetime.fromisoformat(article["published_at"]),
                    media_name=article["media"]["label"],
                    media_label=article["media"]["name"] or "",
                )
                for article in page
                # Full-text articles only
                if article["text"] and article["media"]["label"] not in BLOCKED_MEDIAS
            ],
            ignore_conflicts=True,
        )

    articles_count = ITNArticle.objects.count() - articles_count
    logger.info(f"Synced {articles_count} ITN articles")


def update_article_embedding_vector(obj: ITNArticle):
    content = "\n".join([obj.title, obj.text])
    chunk_embeddings = []

    # Step 1: generate embedding chunks
    for chunk in chunked_tokens(content):
        chunk_embeddings.append(
            generate_text_embed_vector(chunk, LLMFeature.EMBEDDINGS_ITN)
        )

    # Step 2: weight them
    vector = np.average(
        chunk_embeddings, axis=0, weights=[len(ch) for ch in chunk_embeddings]
    )

    obj.embedding_vector = vector
    obj.save()


def generate_related_posts_for_article(article: ITNArticle):
    """
    Generates related posts for the given ITN Article

    Generates relevant posts for the given ITN article and saves them to the PostArticle cache table
    """

    relevant_posts = (
        Post.objects.filter_public()
        .filter_published()
        .annotate(distance=CosineDistance("embedding_vector", article.embedding_vector))
        .filter(distance__lte=MAX_RELEVANT_DISTANCE)
        # Skip generation for notebooks
        .filter_questions()
    )

    PostArticle.objects.bulk_create(
        [
            PostArticle(article=article, post=post, distance=post.distance)
            for post in relevant_posts
        ],
        ignore_conflicts=True,
        batch_size=100,
    )


def generate_related_articles_for_post(post: Post):
    """
    Generates related ITN Articles for the given Post and saves them in the PostArticle cache table.
    Takes only 20 relevant objects
    """

    # Skip generation for notebooks
    if post.notebook_id:
        return

    relevant_articles = (
        ITNArticle.objects.annotate(
            distance=CosineDistance("embedding_vector", post.embedding_vector)
        )
        .filter(
            distance__lte=MAX_RELEVANT_DISTANCE,
            # Take only fresh news
            created_at__gte=timezone.now() - timedelta(days=2),
        )
        .order_by("distance")[:20]
    )

    PostArticle.objects.bulk_create(
        [
            PostArticle(article=article, post=post, distance=article.distance)
            for article in relevant_articles
        ],
        ignore_conflicts=True,
    )


def rebuild_related_articles_for_post(post: Post):
    """
    Replaces the post's PostArticle rows after its embedding vector is regenerated,
    matching it against every stored article as generate_related_posts_for_article
    does. Rows are dated by the article, since news hotness decays by row age.
    """

    if post.notebook_id:
        return

    # Atomic, so a failure keeps the previous matches
    with transaction.atomic():
        PostArticle.objects.filter(post=post).delete()

        if post.embedding_vector is None:
            return

        relevant_articles = (
            ITNArticle.objects.filter(embedding_vector__isnull=False)
            .annotate(
                distance=CosineDistance("embedding_vector", post.embedding_vector)
            )
            .filter(distance__lte=MAX_RELEVANT_DISTANCE)
            .only("id", "created_at")
        )

        PostArticle.objects.bulk_create(
            [
                PostArticle(
                    article=article,
                    post=post,
                    distance=article.distance,
                    created_at=article.created_at,
                )
                for article in relevant_articles
            ],
            ignore_conflicts=True,
            batch_size=100,
        )


def _iter_unit_vector_chunks(articles, id_field: str):
    """Yields (ids, unit-length float32 matrix) per chunk, oldest article first."""
    rows = (
        articles
        # Same-batch articles share created_at
        .order_by("created_at", "id")
        .values_list(id_field, "embedding_vector")
        .iterator(chunk_size=ARTICLE_CLUSTER_CHUNK_SIZE)
    )
    for chunk in batched(rows, ARTICLE_CLUSTER_CHUNK_SIZE):
        ids, vectors = zip(*chunk)
        vectors = np.stack(vectors)
        vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)
        yield np.array(ids), vectors


def _load_unit_vectors(articles):
    """Returns (pks, unit-length float32 matrix), oldest article first."""
    count = articles.count()
    pks = np.empty(count, dtype=np.int64)
    vectors = None
    size = 0

    for chunk_pks, chunk_vectors in _iter_unit_vector_chunks(articles, "pk"):
        # Rows can appear between the count and the read
        chunk_pks = chunk_pks[: count - size]
        if vectors is None:
            vectors = np.empty((count, chunk_vectors.shape[1]), dtype=np.float32)

        end = size + len(chunk_pks)
        pks[size:end] = chunk_pks
        vectors[size:end] = chunk_vectors[: len(chunk_pks)]
        size = end

    return pks[:size], vectors[:size] if size else None


def assign_article_clusters():
    """Group near-duplicate articles (same story, different outlets/rewrites) so
    that repeated coverage counts only once towards a post's news hotness.

    Uses single-link assignment against already-clustered articles: each not yet
    clustered article joins the cluster of its nearest neighbour within
    ARTICLE_CLUSTER_MAX_DISTANCE, or starts its own cluster otherwise. Processed
    oldest-first so earlier articles act as cluster representatives.

    Embeddings (3072-dim) exceed pgvector's index limit. Only unclustered
    articles are held in memory.
    """
    embedded = ITNArticle.objects.filter(embedding_vector__isnull=False)

    pks, vectors = _load_unit_vectors(embedded.filter(cluster_id__isnull=True))
    if not len(pks):
        return

    # Cosine similarity to, and cluster of, the nearest clustered article so far
    best_similarity = np.full(len(pks), -np.inf, dtype=np.float32)
    cluster_ids = np.zeros(len(pks), dtype=np.int64)
    rows = np.arange(len(pks))

    for chunk_cluster_ids, chunk_vectors in _iter_unit_vector_chunks(
        embedded.filter(cluster_id__isnull=False), "cluster_id"
    ):
        similarities = vectors @ chunk_vectors.T
        nearest = similarities.argmax(axis=1)
        nearest_similarity = similarities[rows, nearest]
        closer = nearest_similarity > best_similarity
        best_similarity[closer] = nearest_similarity[closer]
        cluster_ids[closer] = chunk_cluster_ids[nearest[closer]]

    for idx in range(len(pks)):
        # Articles assigned by earlier iterations are candidates too
        if idx:
            similarities = vectors[:idx] @ vectors[idx]
            nearest = similarities.argmax()
            if similarities[nearest] > best_similarity[idx]:
                best_similarity[idx] = similarities[nearest]
                cluster_ids[idx] = cluster_ids[nearest]

        if best_similarity[idx] < 1 - ARTICLE_CLUSTER_MAX_DISTANCE:
            cluster_ids[idx] = pks[idx]

    ITNArticle.objects.bulk_update(
        [
            ITNArticle(pk=int(pk), cluster_id=int(cluster_id))
            for pk, cluster_id in zip(pks, cluster_ids)
        ],
        fields=["cluster_id"],
        batch_size=1000,
    )


def get_post_similar_articles(post: Post):
    return (
        PostArticle.objects.filter(
            pk__in=PostArticle.objects.filter(
                post=post,
                article__is_removed=False,
                created_at__gte=timezone.now() - timedelta(days=14),
            )
            .order_by("distance")
            .values_list("id")[:18]
        )
        .order_by("-created_at")
        .select_related("article")
    )


def remove_article(article: ITNArticle):
    article.is_removed = True
    article.save(update_fields=["is_removed"])
