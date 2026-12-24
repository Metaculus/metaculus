import io

import pytest
from PIL import Image
from django.core.files.storage import InMemoryStorage, storages
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.exceptions import ValidationError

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
        "name,data,stored_name",
        [
            pytest.param("chart.png", image_bytes("PNG"), "chart.png", id="png"),
            # A valid GIF with a page appended still passes Pillow's check
            pytest.param(
                "pic.html", image_bytes("GIF") + HTML, "pic.gif", id="gif-with-page"
            ),
            pytest.param(
                "IMG_1.jpg",
                image_bytes(
                    "MPO", save_all=True, append_images=[Image.new("RGB", (1, 1))]
                ),
                "IMG_1.jpg",
                id="multi-picture-jpeg",
            ),
        ],
    )
    def test_stores_under_detected_extension(self, storage, name, data, stored_name):
        url = validate_and_upload_image(SimpleUploadedFile(name, data))

        assert url == f"https://cdn.test/user_uploaded/{stored_name}"

    def test_long_dotted_names_fit_the_name_limit(self, storage):
        name = f"v2.{'a.b' * 30}.png"

        # The second upload takes the suffix Django appends to a taken name
        urls = {
            validate_and_upload_image(SimpleUploadedFile(name, image_bytes("PNG")))
            for _ in range(2)
        }

        assert len(urls) == 2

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
