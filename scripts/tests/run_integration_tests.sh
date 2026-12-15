#!/bin/bash
set -x
set -e
set -o pipefail

cleanup() {
    for process in "next-server" "gunicorn" "dramatiq"; do
        PID=$(ps aux | awk -v process=$process '$0 ~ process && $0 !~ /awk/ {print $2}')
        kill -s SIGTERM $PID || true
    done
}

trap cleanup EXIT
trap "exit" INT TERM ERR

export DATABASE_URL=postgres://postgres:postgres@localhost:5432/test_metaculus

# The test dump predates Post.open_time, which the Open feed filter uses.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE posts_post AS post
SET open_time = question.open_time
FROM questions_question AS question
WHERE post.question_id = question.id AND post.open_time IS NULL;
SQL

# Start the frontend and backend processes in the background,
# and use sed to add a prefix to each of their stdout and stderr printed lines
uv run  ./manage.py collectstatic --noinput
(uv run gunicorn metaculus_web.wsgi:application --log-level=debug --bind 0.0.0.0:8000 2>&1 | sed 's/^/[Backend]: /') &
(uv run ./manage.py rundramatiq --processes 1 --threads 1 2>&1 | sed 's/^/[Dramatiq]: /') &
(cd front_end && bun run start 2>&1 | sed 's/^/[Frontend]: /') &

# Gunicorn can send a body on HEAD for the health check, which Node rejects.
bun x wait-on http-get://localhost:8000/api/healthcheck/ http://localhost:3000 --timeout 30000

# Run pytest without Django plugins or the conf test, as the global DB setup/parmas
# interfere with running the backend in prod "mode"
uv run pytest -s -p no:django -c - --noconftest --log-cli-level=INFO tests/integration/*.py | sed 's/^/[Tests] /'
