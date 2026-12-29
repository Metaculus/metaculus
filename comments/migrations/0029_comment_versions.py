import difflib

from django.db import migrations

from utils.models import ModelBatchUpdater

BATCH_SIZE = 500


def restore_previous_texts(apps, schema_editor):
    CommentVersion = apps.get_model("comments", "CommentVersion")
    versions = CommentVersion.objects.only("id", "text")

    with ModelBatchUpdater(
        model_class=CommentVersion, fields=["text"], batch_size=BATCH_SIZE
    ) as updater:
        for version in versions.iterator(chunk_size=BATCH_SIZE):
            version.text = "\n".join(difflib.restore(version.text.split("\n"), 1))
            updater.append(version)


class Migration(migrations.Migration):

    dependencies = [
        ("comments", "0028_drop_orphan_comment_text_search_idx"),
    ]

    operations = [
        migrations.RenameModel(old_name="CommentDiff", new_name="CommentVersion"),
        migrations.RenameField(
            model_name="commentversion", old_name="text_diff", new_name="text"
        ),
        migrations.RunPython(restore_previous_texts),
    ]
