import pytest
from django.http import HttpResponse
from django.test import RequestFactory

from utils.middlewares import AdminCSPMiddleware


class TestAuthenticationRequiredMiddleware:
    def test_anon(self, anon_client, settings):
        settings.PUBLIC_AUTHENTICATION_REQUIRED = True
        response = anon_client.get("/api/posts/")

        assert response.status_code == 404

    def test_user(self, user1_client, settings):
        settings.PUBLIC_AUTHENTICATION_REQUIRED = True
        response = user1_client.get("/api/posts/")

        assert response.status_code == 200


class TestAdminCSPMiddleware:
    @pytest.mark.parametrize(
        "path,debug,status,expected",
        [
            ("/admin/", False, 200, True),
            ("/admin/users/user/", True, 200, True),
            ("/admin/users/user/", False, 500, True),
            ("/admin/users/user/", True, 500, False),
            ("/api/posts/", False, 200, False),
        ],
    )
    def test_applies_to_admin_only(self, settings, path, debug, status, expected):
        settings.DEBUG = debug
        middleware = AdminCSPMiddleware(lambda _: HttpResponse(status=status))

        response = middleware(RequestFactory().get(path))

        assert response.has_header("Content-Security-Policy") is expected

    def test_reports_to_backend_sentry(self, settings):
        settings.SENTRY_DNS = None
        assert "report-uri" not in AdminCSPMiddleware.build_policy("testserver")

        settings.SENTRY_DNS = "https://key@o1.ingest.sentry.io/42"
        settings.METACULUS_ENV = "prod"
        assert AdminCSPMiddleware.build_policy("testserver").endswith(
            "; report-uri https://o1.ingest.sentry.io/api/42/security/"
            "?sentry_key=key&sentry_environment=prod"
        )

    def test_policy_blocks_inline_scripts(self, client):
        policy = client.get("/admin/")["Content-Security-Policy"]
        directives = dict(item.split(" ", 1) for item in policy.split("; "))

        assert directives["script-src"] == (
            "testserver/static/ testserver/admin/jsi18n/"
        )
