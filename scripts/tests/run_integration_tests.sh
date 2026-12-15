#!/bin/bash
set -e
set -o pipefail

export DATABASE_URL="postgres://postgres:postgres@localhost:${INTEGRATION_DB_PORT:-5432}/test_metaculus"
export DJANGO_SETTINGS_MODULE=tests.integration.settings

# The dump contains existing IDs but does not advance their sequences.
uv run ./manage.py sqlsequencereset posts questions comments | psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL"
uv run ./manage.py collectstatic --noinput

cleanup() {
    kill -TERM "$backend" "$frontend" 2>/dev/null || true
    wait "$backend" "$frontend" 2>/dev/null || true
}
uv run gunicorn metaculus_web.wsgi:application --bind 0.0.0.0:8000 > >(sed 's/^/[Backend]: /') 2>&1 &
backend=$!
(cd front_end && exec ./node_modules/.bin/next start) > >(sed 's/^/[Frontend]: /') 2>&1 &
frontend=$!
trap cleanup EXIT
trap 'exit 1' INT TERM

# Gunicorn can send a body on HEAD for the health check, which Node rejects.
bun x wait-on http-get://localhost:8000/api/healthcheck/ http://localhost:3000 --timeout 30000

# Don't run against another service already listening on a test port.
kill -0 "$backend" "$frontend"

# Use the same settings and database as the live server, isolated from unit test setup.
uv run python -m pytest -s -c - --confcutdir=tests/integration \
    --log-cli-level=INFO tests/integration | sed 's/^/[Tests] /'
