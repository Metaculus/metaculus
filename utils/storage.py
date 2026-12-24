import posixpath

from storages.backends.s3 import S3Storage

# Raster formats only: SVG and HTML run scripts when opened from the media domain
IMAGE_CONTENT_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".jpe": "image/jpeg",
    ".jfif": "image/jpeg",
    ".png": "image/png",
    ".apng": "image/apng",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
}


class MediaStorage(S3Storage):
    def get_object_parameters(self, name):
        params = super().get_object_parameters(name)
        # Without this S3Storage stores the Content-Type the uploader declared
        extension = posixpath.splitext(name)[1].lower()
        params["ContentType"] = IMAGE_CONTENT_TYPES.get(
            extension, self.default_content_type
        )

        return params
