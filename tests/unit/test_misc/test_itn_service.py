import datetime

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from django.utils.timezone import make_aware
from freezegun import freeze_time

from comments.models import KeyFactorNews
from misc.models import ITNArticle, PostArticle
from misc.services.itn import (
    assign_article_clusters,
    clear_old_itn_news,
    rebuild_related_articles_for_post,
    sync_itn_news,
)
from questions.models import Question
from tests.unit.test_misc.factories import factory_itn_article
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import create_question


def _article(vector, created_at, **kwargs):
    return factory_itn_article(
        embedding_vector=vector,
        created_at=make_aware(datetime.datetime(*created_at)),
        **kwargs,
    )


def test_assign_article_clusters_groups_near_duplicates():
    # Processed oldest-first, so the earliest article of each story becomes the
    # cluster representative. Vectors are chosen so a/b and c/d are within the
    # ARTICLE_CLUSTER_MAX_DISTANCE (0.1) cosine radius, while the two stories are
    # far apart.
    a = _article([1, 0, 0], (2025, 4, 1))  # story 1 representative
    b = _article([10, 1, 0], (2025, 4, 2))  # near-duplicate of a
    c = _article([0, 1, 0], (2025, 4, 3))  # story 2 representative
    d = _article([0, 10, 1], (2025, 4, 4))  # near-duplicate of c

    assign_article_clusters()

    for obj in (a, b, c, d):
        obj.refresh_from_db()

    # a starts its own cluster; b joins it.
    assert a.cluster_id == a.pk
    assert b.cluster_id == a.pk
    # c is too far from story 1, so it opens a new cluster; d joins c.
    assert c.cluster_id == c.pk
    assert d.cluster_id == c.pk


def test_assign_article_clusters_starts_new_cluster_without_neighbour():
    article = _article([1, 0, 0], (2025, 4, 1))

    assign_article_clusters()

    article.refresh_from_db()
    assert article.cluster_id == article.pk


def test_assign_article_clusters_skips_already_clustered_and_unembedded():
    # Already-clustered articles keep their cluster; articles without an embedding
    # are ignored entirely.
    clustered = _article([1, 0, 0], (2025, 4, 1), cluster_id=999)
    unembedded = factory_itn_article(embedding_vector=None)

    assign_article_clusters()

    clustered.refresh_from_db()
    unembedded.refresh_from_db()
    assert clustered.cluster_id == 999
    assert unembedded.cluster_id is None


def _post(vector):
    return factory_post(
        question=create_question(question_type=Question.QuestionType.BINARY),
        embedding_vector=vector,
    )


@freeze_time("2025-04-10")
def test_rebuild_related_articles_for_post_rebuilds_matches():
    post = _post([1, 0, 0])
    near = _article([1, 0.1, 0], (2025, 4, 4))
    far = _article([0, 1, 0], (2025, 4, 9))
    # Matched from the post's previous vector
    PostArticle.objects.create(post=post, article=far, distance=0.1)

    rebuild_related_articles_for_post(post)

    matches = list(PostArticle.objects.filter(post=post))
    assert [m.article_id for m in matches] == [near.pk]
    # Dated by the article, so time decay treats old coverage as old
    assert matches[0].created_at == near.created_at


def test_rebuild_related_articles_for_post_without_vector_clears_matches():
    post = _post(None)
    article = _article([1, 0, 0], (2025, 4, 4))
    PostArticle.objects.create(post=post, article=article, distance=0.1)

    rebuild_related_articles_for_post(post)

    assert not PostArticle.objects.filter(post=post).exists()


def test_rebuild_related_articles_for_post_keeps_matches_on_failure(mocker):
    post = _post([1, 0, 0])
    article = _article([1, 0, 0], (2025, 4, 4))
    match = PostArticle.objects.create(post=post, article=article, distance=0.1)
    mocker.patch.object(
        PostArticle.objects, "bulk_create", side_effect=RuntimeError("boom")
    )

    with pytest.raises(RuntimeError):
        rebuild_related_articles_for_post(post)

    assert PostArticle.objects.filter(pk=match.pk).exists()


@pytest.mark.parametrize("chunk_size", [1, 2, 500])
def test_assign_article_clusters_joins_existing_cluster(mocker, chunk_size):
    mocker.patch("misc.services.itn.ARTICLE_CLUSTER_CHUNK_SIZE", chunk_size)

    _article([0, 0, 1], (2025, 4, 1), cluster_id=111)
    _article([1, 0, 0], (2025, 4, 2), cluster_id=999)
    # Clustered articles are candidates even when newer than the new article
    _article([0, 1, 0], (2025, 4, 9), cluster_id=555)
    near_999 = _article([10, 1, 0], (2025, 4, 3))
    near_555 = _article([0, 10, 1], (2025, 4, 4))
    far = _article([1, 1, 1], (2025, 4, 5))

    assign_article_clusters()

    for obj in (near_999, near_555, far):
        obj.refresh_from_db()

    assert near_999.cluster_id == 999
    assert near_555.cluster_id == 555
    assert far.cluster_id == far.pk


def test_assign_article_clusters_prefers_nearest_across_new_and_existing():
    _article([20, 8, 0], (2025, 4, 1), cluster_id=999)
    a = _article([20, 0, 8], (2025, 4, 2))  # too far from 999: own cluster
    b = _article([20, 3, 6], (2025, 4, 3))  # within range of both, nearer to a
    c = _article([20, 6, 3], (2025, 4, 4))  # within range of all, nearest to 999

    assign_article_clusters()

    for obj in (a, b, c):
        obj.refresh_from_db()

    assert a.cluster_id == a.pk
    assert b.cluster_id == a.pk
    assert c.cluster_id == 999


def test_clear_old_itn_news_deletes_without_reading_text_or_embeddings(user1):
    old = _article([1, 0, 0], (2025, 4, 1))
    fresh = factory_itn_article(embedding_vector=[0, 1, 0], created_at=timezone.now())
    factory_itn_article(created_at=timezone.now() + datetime.timedelta(days=365))
    PostArticle.objects.create(
        article=old, post=factory_post(author=user1), distance=0.1
    )
    news = KeyFactorNews.objects.create(itn_article=old)

    with CaptureQueriesContext(connection) as ctx:
        clear_old_itn_news()

    assert list(ITNArticle.objects.values_list("pk", flat=True)) == [fresh.pk]
    assert not PostArticle.objects.exists()
    news.refresh_from_db()
    assert news.itn_article is None
    select_lists = [
        q["sql"].split(" FROM ")[0]
        for q in ctx.captured_queries
        if q["sql"].startswith("SELECT")
    ]
    assert not any('."text"' in s or "embedding_vector" in s for s in select_lists)


@freeze_time("2026-12-09 12:00:00")
def test_sync_itn_news_fetches_from_api(mocker, settings):
    settings.ITN_API_URL = "https://itn.test/itn-api"
    settings.ITN_API_KEY = "key"
    mocker.patch("misc.services.itn.ITN_API_PAGE_SIZE", 3)
    factory_itn_article(
        aid=1, created_at=datetime.datetime(2026, 12, 8, 12, tzinfo=datetime.UTC)
    )

    def article(aid, label="reuters", text="Body", name="Reuters"):
        return {
            "id": aid,
            "title": f"T{aid}",
            "text": text,
            "url": f"https://x.test/{aid}",
            "image_url": "https://x.test/i.jpg",
            "published_at": "2026-12-09T08:15:00Z",
            "media": {
                "label": label,
                "name": name,
                "favicon_url": "https://x.test/f.ico",
            },
        }

    def page(results, next_url):
        return mocker.Mock(
            **{"json.return_value": {"count": 5, "next": next_url, "results": results}}
        )

    get = mocker.patch(
        "misc.services.itn.requests.get",
        side_effect=[
            page([article(1), article(2)], "next"),
            page(
                [article(3, label="rt"), article(4, text=""), article(5, name=None)],
                None,
            ),
        ],
    )

    sync_itn_news()

    assert set(ITNArticle.objects.values_list("aid", flat=True)) == {1, 2, 5}
    stored = ITNArticle.objects.get(aid=2)
    assert (stored.media_name, stored.media_label) == ("reuters", "Reuters")
    assert (stored.img_url, stored.favicon_url) == (
        "https://x.test/i.jpg",
        "https://x.test/f.ico",
    )
    assert ITNArticle.objects.get(aid=5).media_label == ""
    assert stored.created_at == datetime.datetime(
        2026, 12, 9, 8, 15, tzinfo=datetime.UTC
    )

    first, second = get.call_args_list
    assert first.args == ("https://itn.test/itn-api/articles",)
    assert first.kwargs["headers"] == {"Authorization": "Bearer key"}
    assert first.kwargs["params"] == {
        "since": "2026-12-08T11:00:00Z",
        "order": "asc",
        "limit": 3,
        "offset": 0,
    }
    assert second.kwargs["params"]["offset"] == 2


@freeze_time("2026-12-09 12:00:00")
def test_sync_itn_news_ignores_future_dated_articles(mocker, settings):
    settings.ITN_API_URL = "https://itn.test/itn-api"
    for created_at in ((2026, 12, 7), (2027, 5, 1)):
        factory_itn_article(
            created_at=datetime.datetime(*created_at, tzinfo=datetime.UTC)
        )
    get = mocker.patch(
        "misc.services.itn.requests.get",
        return_value=mocker.Mock(
            **{"json.return_value": {"count": 0, "next": None, "results": []}}
        ),
    )

    sync_itn_news()

    assert get.call_args.kwargs["params"]["since"] == "2026-12-06T23:00:00Z"
