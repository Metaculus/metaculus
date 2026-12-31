import logging
import time
from functools import partial

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from misc.services.itn import rebuild_related_articles_for_post
from posts.models import Post
from posts.services.search import update_post_search_embedding_vector
from utils.management import parallel_command_executor

logger = logging.getLogger(__name__)


def process_posts(post_ids, worker_idx, rebuild_matches=False):
    failed_ids = []

    for idx, post in enumerate(
        Post.objects.filter(id__in=post_ids).iterator(chunk_size=100)
    ):
        try:
            update_post_search_embedding_vector(post)
            if rebuild_matches:
                rebuild_related_articles_for_post(post)
            if idx % 10 == 0:
                print(
                    f"[W{worker_idx}] Processed total {idx} of {len(post_ids)} records"
                )
        except Exception:
            logger.exception(
                f"Error during generation of the vector for post {post.id}"
            )
            failed_ids.append(post.id)

    # Raised after the loop so one bad post doesn't stop the rest
    if failed_ids:
        raise CommandError(
            f"[W{worker_idx}] Failed for {len(failed_ids)} posts: {failed_ids}"
        )


class Command(BaseCommand):
    help = "Generates search embeds"

    def add_arguments(self, parser):
        parser.add_argument(
            "--num_processes",
            type=int,
            default=1,
            help="Number of processes to use for processing (default: 10)",
        )
        parser.add_argument(
            "--all",
            action="store_true",
            help=(
                "Regenerate existing embeddings too, and rebuild the posts' ITN "
                "article matches from the new vectors"
            ),
        )
        parser.add_argument(
            "--open",
            action="store_true",
            help="With --all: only published posts that have not closed",
        )

    def handle(self, *args, **options):
        handler = process_posts
        qs = Post.objects.filter(embedding_vector__isnull=True)

        if options["all"]:
            handler = partial(process_posts, rebuild_matches=True)
            qs = Post.objects.all()
            if options["open"]:
                qs = qs.filter_published().filter(
                    actual_close_time__isnull=True,
                    scheduled_close_time__gt=timezone.now(),
                    resolved=False,
                )

        post_ids = list(qs.order_by("-id").values_list("id", flat=True))

        tm = time.time()

        parallel_command_executor(
            post_ids, handler, num_processes=options["num_processes"]
        )

        print(
            f"\nCompleted processing {len(post_ids)} records in {round(time.time() - tm)}s"
        )
