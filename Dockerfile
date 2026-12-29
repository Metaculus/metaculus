FROM node:24.24.0-bookworm-slim AS node
FROM oven/bun:1.4.5 AS bun

FROM python:3.12-slim-bookworm AS base

# Copy Node.js from official image (same Debian base, glibc compatible)
COPY --from=node /usr/local/bin/node /usr/local/bin/
COPY --from=bun /usr/local/bin/bun /usr/local/bin/

ARG NGINX_MIN_VERSION=1.30.7

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gettext \
    gnupg \
    libpq5 \
    libjemalloc2 \
    && curl -fsSL https://nginx.org/keys/nginx_signing.key \
        | gpg --dearmor -o /usr/share/keyrings/nginx-archive-keyring.gpg \
    && printf "deb [signed-by=/usr/share/keyrings/nginx-archive-keyring.gpg] https://nginx.org/packages/debian bookworm nginx\n" \
        > /etc/apt/sources.list.d/nginx.list \
    && apt-get update && apt-get install -y --no-install-recommends nginx \
    && nginx_version="$(nginx -v 2>&1 | sed -E 's#^nginx version: nginx/##')" \
    && dpkg --compare-versions "$nginx_version" ge "$NGINX_MIN_VERSION" \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* \
    && ln -s /usr/lib/*/libjemalloc.so.2 /usr/lib/libjemalloc.so.2

# ============================================================
# FRONTEND DEPENDENCIES
# ============================================================
FROM base AS frontend_deps
WORKDIR /app/front_end

COPY front_end/package.json front_end/bun.lock ./
ENV NODE_ENV=production
RUN bun install --frozen-lockfile

# What the running app needs, without the devDependencies used to build it
FROM base AS frontend_runtime_deps
WORKDIR /app/front_end

COPY front_end/package.json front_end/bun.lock ./
RUN bun install --frozen-lockfile --production

# ============================================================
# BACKEND DEPENDENCIES
# ============================================================
FROM base AS backend_deps
WORKDIR /app

# Install build dependencies for any packages that need compilation
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /uvx /usr/local/bin/
COPY pyproject.toml uv.lock .python-version ./
ENV UV_PROJECT_ENVIRONMENT=/app/venv
RUN uv sync --frozen --no-dev

# ============================================================
# DJANGO STATIC FILES (runs in parallel with frontend build)
# ============================================================
FROM base AS backend_static
WORKDIR /app

COPY . /app/
COPY --from=backend_deps /app/venv /app/venv

RUN . venv/bin/activate && ./manage.py collectstatic --noinput

# ============================================================
# EMAIL TEMPLATES (MJML -> HTML, runs in parallel with frontend build)
# ============================================================
FROM base AS email_templates
WORKDIR /app

COPY --from=backend_deps /app/venv /app/venv

# Keep in sync with the mjml version in unit_tests.yml, integration_tests.yml
# and the README. Installed before the source copy so editing a template does
# not reinstall the compiler. npm is unavailable here (the base stage copies
# only the node binary), so this uses bun.
ARG MJML_VERSION=5.4.0
ENV BUN_INSTALL=/opt/bun
ENV PATH=/opt/bun/bin:$PATH
RUN bun add -g "mjml@${MJML_VERSION}"

COPY . /app/

# Compile in place, then stage the output under repo-relative paths so the final
# image picks up every app's templates with a single COPY.
RUN . venv/bin/activate \
    && ./manage.py mjml_compose \
    && find . -path '*/templates/emails/*.html' -exec install -D {} /email_build/{} \;

# ============================================================
# FRONTEND BUILD
# ============================================================
FROM frontend_deps AS frontend_build
WORKDIR /app

# Copy only frontend source files
COPY front_end/ /app/front_end/

# Identifies this frontend version, so open tabs can tell when it changed.
# final_env must set the same value: if it's missing at runtime, every link click
# becomes a full page load.
ARG NEXT_DEPLOYMENT_ID
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID

# Build frontend
#
# Next.js derives server action IDs from the encryption key and picks a random key
# per build by default, which breaks every action in tabs opened before a deploy.
# This fixed value keeps the IDs stable. It isn't a secret: it ends up in the
# image, which is public. To encrypt with a private key, set
# NEXT_SERVER_ACTIONS_ENCRYPTION_KEY at runtime. Different keys only work without
# inline server actions, which the metaculus/no-inline-server-directive lint rule
# blocks.
ENV NODE_ENV=production
RUN cd front_end \
    && NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="$(printf '%-32s' metaculus-server-action-ids | base64)" \
        NODE_OPTIONS=--max-old-space-size=8192 bun run build \
    && rm -rf .next/cache

# ============================================================
# FINAL ENVIRONMENT
# ============================================================
FROM base AS final_env
RUN mkdir -p /app && chown 1001:0 /app
WORKDIR /app

# Configure nginx
COPY ./scripts/nginx/ /
RUN rm -f /etc/nginx/sites-enabled/default /etc/nginx/sites-available/default /etc/nginx/conf.d/default.conf \
    && mkdir -p /var/cache/nginx /var/log/nginx /var/lib/nginx \
    && touch /run/nginx.pid \
    && chown -R 1001:0 /var/cache/nginx /var/log/nginx /var/lib/nginx /run/nginx.pid /etc/nginx \
    && chmod -R 755 /var/lib/nginx /var/log/nginx

# Copy dependencies from build stages. Keep these above the source code: a layer
# is rebuilt and uploaded again whenever one before it changes.
COPY --chown=1001:0 --from=backend_deps /app/venv /app/venv
COPY --chown=1001:0 --from=frontend_runtime_deps /app/front_end/node_modules /app/front_end/node_modules

# Copy ALL source code (backend + frontend source, but .next is overwritten)
COPY --chown=1001:0 . /app/

# Copy pre-built frontend (overwrites the source-only front_end/.next)
COPY --chown=1001:0 --from=frontend_build /app/front_end/.next /app/front_end/.next

# Copy pre-collected Django static files
COPY --chown=1001:0 --from=backend_static /app/staticfiles /app/staticfiles

# Copy compiled MJML email templates (never present in the build context)
COPY --chown=1001:0 --from=email_templates /email_build/ /app/

# Switch to non-root user
RUN mkdir -p /home/app && chown 1001:0 /home/app
USER 1001

# Runtime configuration
ARG NEXT_DEPLOYMENT_ID
ENV HOME=/home/app \
    NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID \
    PORT=8080 \
    GUNICORN_WORKERS=4 \
    NODE_INSTANCES=1 \
    NODE_HEAP_SIZE=1024 \
    LD_PRELOAD=/usr/lib/libjemalloc.so.2 \
    MALLOC_CONF=background_thread:true,dirty_decay_ms:1000,muzzy_decay_ms:1000

EXPOSE 8080

# ============================================================
# FINAL TARGETS
# ============================================================
FROM final_env AS release
CMD ["scripts/prod/release.sh"]

FROM final_env AS web
CMD ["scripts/prod/startapp.sh"]

FROM final_env AS django_cron
CMD ["scripts/prod/django_cron.sh"]

FROM final_env AS dramatiq_worker
CMD ["scripts/prod/run_dramatiq.sh"]

FROM final_env AS all_runners
CMD ["scripts/prod/run_all.sh"]
