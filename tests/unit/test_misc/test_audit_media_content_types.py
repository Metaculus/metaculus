import io

from django.core.management import call_command


def test_lists_files_not_stored_as_images(mocker):
    storage = mocker.patch(
        "misc.management.commands.audit_media_content_types.default_storage"
    )
    storage.bucket.objects.filter.return_value = [
        mocker.Mock(key=key, **{"Object.return_value.content_type": content_type})
        for key, content_type in [
            ("user_uploaded/chart.png", "image/png"),
            ("user_uploaded/page.gif", "text/html"),
        ]
    ]
    out = io.StringIO()

    call_command("audit_media_content_types", stdout=out)

    assert out.getvalue().splitlines() == [
        "text/html\tuser_uploaded/page.gif",
        "1 files are not stored as images",
    ]
