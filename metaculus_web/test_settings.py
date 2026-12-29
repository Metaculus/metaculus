import os
from urllib.parse import urlsplit

from .settings import *  # noqa
from .settings import CACHES
import dj_database_url

DATABASES = {
    "default": {
        **dj_database_url.config(
            env="TEST_DATABASE_URL",
            conn_max_age=600,
            default="postgres:///metaculus",
            engine="utils.db_backend",
        ),
    },
}

TEST = True

# Tests write aggregates without committing, so cached rows would go stale
AGGREGATE_CACHE_ENABLED = False

# Some tests clear the whole cache, so each pytest-xdist worker needs its own Redis
# database. 0 and 1 are the default cache and queue. Redis has 16 by default, so it
# rejects connections from a 15th worker.
if xdist_worker := os.environ.get("PYTEST_XDIST_WORKER"):
    redis_db = 2 + int(xdist_worker.removeprefix("gw"))
    CACHES["default"]["LOCATION"] = (
        urlsplit(CACHES["default"]["LOCATION"])._replace(path=f"/{redis_db}").geturl()
    )
