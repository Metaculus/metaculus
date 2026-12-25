import io
import re

import pytest
from PIL import Image
from django.core.files.storage import InMemoryStorage, storages
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.exceptions import ValidationError
from rest_framework.reverse import reverse

from utils.files import IMAGE_FORMAT_EXTENSIONS, validate_and_upload_image
from utils.storage import IMAGE_CONTENT_TYPES, MediaStorage

HTML = b"<html><script>alert(document.domain)</script></html>"


def image_bytes(image_format: str, **save_kwargs) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (1, 1)).save(buffer, format=image_format, **save_kwargs)
    return buffer.getvalue()


@pytest.fixture
def storage(mocker):
    return mocker.patch(
        "utils.files.default_storage", InMemoryStorage(base_url="https://cdn.test/")
    )


class TestValidateAndUploadImage:
    @pytest.mark.parametrize(
        "name,data,extension",
        [
            pytest.param("chart.png", image_bytes("PNG"), ".png", id="png"),
            # A valid GIF with a page appended still passes Pillow's check
            pytest.param(
                "pic.html", image_bytes("GIF") + HTML, ".gif", id="gif-with-page"
            ),
            pytest.param(
                "IMG_1.jpg",
                image_bytes(
                    "MPO", save_all=True, append_images=[Image.new("RGB", (1, 1))]
                ),
                ".jpg",
                id="multi-picture-jpeg",
            ),
        ],
    )
    def test_names_the_file_itself(self, storage, name, data, extension):
        url = validate_and_upload_image(SimpleUploadedFile(name, data))

        assert re.fullmatch(
            r"https://cdn\.test/user_uploaded/[0-9a-f]{32}" + re.escape(extension), url
        )

    @pytest.mark.parametrize(
        "upload",
        [
            None,
            "not a file",
            SimpleUploadedFile("pic.gif", HTML),
            SimpleUploadedFile("pic.bmp", image_bytes("BMP")),
        ],
        ids=["missing", "not-a-file", "not-an-image", "unsupported-format"],
    )
    def test_rejects(self, storage, upload):
        with pytest.raises(ValidationError):
            validate_and_upload_image(upload)

        assert not storage.exists("user_uploaded")


class TestUploadImageView:
    url = reverse("post-upload-image")

    def test_stores_the_detected_type(self, user1_client, mocker):
        mocker.patch.object(storages["default"], "exists", return_value=False)
        bucket = mocker.patch.object(
            MediaStorage, "bucket", new_callable=mocker.PropertyMock
        ).return_value
        upload = SimpleUploadedFile(
            "pic.html", image_bytes("GIF") + HTML, content_type="text/html"
        )

        response = user1_client.post(self.url, {"image": upload}, format="multipart")

        assert response.status_code == 200
        assert re.search(r"/user_uploaded/[0-9a-f]{32}\.gif$", response.data["url"])
        upload_fileobj = bucket.Object.return_value.upload_fileobj
        assert (
            upload_fileobj.call_args.kwargs["ExtraArgs"]["ContentType"] == "image/gif"
        )

    @pytest.mark.parametrize("data", [{}, {"image": "not a file"}])
    def test_rejects_a_missing_file(self, user1_client, storage, data):
        response = user1_client.post(self.url, data, format="multipart")

        assert response.status_code == 400


class TestMediaStorage:
    @pytest.mark.parametrize(
        "name,expected",
        [
            ("user_uploaded/pic.gif", "image/gif"),
            ("user_uploaded/pic.JPG", "image/jpeg"),
            ("user_uploaded/pic.jfif", "image/jpeg"),
            ("user_uploaded/pic.html", "application/octet-stream"),
            ("user_uploaded/pic.svg", "application/octet-stream"),
            ("user_uploaded/pic", "application/octet-stream"),
        ],
    )
    def test_content_type_ignores_the_declared_one(self, name, expected):
        upload = SimpleUploadedFile(name, HTML, content_type="text/html")

        params = MediaStorage()._get_write_parameters(name, upload)

        assert params["ContentType"] == expected

    def test_is_the_default_storage(self):
        assert isinstance(storages["default"], MediaStorage)

    def test_knows_every_extension_uploads_are_stored_under(self):
        assert set(IMAGE_FORMAT_EXTENSIONS.values()) <= set(IMAGE_CONTENT_TYPES)
