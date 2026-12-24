import datetime
import posixpath

from PIL import Image
from django.conf import settings
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import UploadedFile
from django.core.files.utils import validate_file_name
from rest_framework.exceptions import ValidationError


def generate_filename(storage, filename: str, upload_to: str = ""):
    """
    Generates Safe filename
    """

    dirname = datetime.datetime.now().strftime(str(upload_to))
    filename = posixpath.join(dirname, filename)
    filename = validate_file_name(filename, allow_relative_path=True)

    return storage.generate_filename(filename)


# The stored extension follows the detected format, never the uploaded filename
IMAGE_FORMAT_EXTENSIONS = {
    "JPEG": ".jpg",
    # Pillow's name for a JPEG holding several pictures, common from phone cameras
    "MPO": ".jpg",
    "PNG": ".png",
    "GIF": ".gif",
    "WEBP": ".webp",
    "AVIF": ".avif",
}


def get_image_extension(image_file: UploadedFile) -> str:
    try:
        image_file.seek(0)
        image = Image.open(image_file)
        image.verify()
        image_file.seek(0)
    except Exception:
        raise ValidationError({"image": "Uploaded file is not a valid image."})

    extension = IMAGE_FORMAT_EXTENSIONS.get(image.format)
    if not extension:
        raise ValidationError({"image": "Unsupported image format."})

    return extension


def validate_and_upload_image(image_file: UploadedFile):
    if not image_file or not isinstance(image_file, UploadedFile):
        raise ValidationError({"image": "No image file provided."})

    if image_file.size > settings.MAX_UPLOAD_SIZE:
        raise ValidationError({"image": "File size exceeds the allowed limit."})

    extension = get_image_extension(image_file)
    # Short enough that save() never has to shorten the name to fit max_length
    stem = posixpath.splitext(image_file.name)[0][:60]

    filename = generate_filename(
        default_storage, f"{stem}{extension}", upload_to="user_uploaded"
    )

    # Save the processed image using the default storage system
    filename = default_storage.save(filename, image_file, max_length=100)

    return default_storage.url(filename)
