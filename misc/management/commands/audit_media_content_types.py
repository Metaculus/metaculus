from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand

from utils.storage import IMAGE_CONTENT_TYPES


class Command(BaseCommand):
    help = (
        "List stored media files whose Content-Type is not an image type. "
        "Files uploaded before MediaStorage kept the type their uploader declared."
    )

    def handle(self, *args, **options):
        image_types = set(IMAGE_CONTENT_TYPES.values())
        found = 0

        for summary in default_storage.bucket.objects.filter(
            Prefix=default_storage.location
        ):
            # Listing omits the Content-Type, so this is one request per file
            content_type = summary.Object().content_type
            if content_type not in image_types:
                found += 1
                self.stdout.write(f"{content_type}\t{summary.key}")

        self.stdout.write(f"{found} files are not stored as images")
