from .settings import *  # noqa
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
