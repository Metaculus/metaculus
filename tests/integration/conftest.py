from uuid import uuid4

import pytest
from django.conf import settings
from playwright.sync_api import sync_playwright

from posts.models import Post
from tests.feed_questions import create_feed_questions
from tests.integration.auth import USERNAME, login
from users.models import User

BASE_URL = "http://localhost:3000"


@pytest.fixture(scope="session")
def draft_title():
    return f"Will the test flight {uuid4().hex[:8]} launch this year?"


@pytest.fixture(scope="session")
def questions(django_db_blocker, draft_title):
    # The live server needs committed rows in the restored integration database.
    db = settings.DATABASES["default"]
    if db["NAME"] != "test_metaculus" or db["HOST"] not in ("localhost", "127.0.0.1"):
        pytest.fail("Run browser tests with scripts/tests/run_integration_tests.sh")
    with django_db_blocker.unblock():
        posts = create_feed_questions(User.objects.get(username="username_2"))
    yield posts
    with django_db_blocker.unblock():
        Post.objects.filter(pk__in=[post.pk for post in posts]).delete()
        # A newly created draft has its original title but no translated title yet.
        Post.objects.rewrite(False).filter(
            author__username=USERNAME,
            title=draft_title,
            curation_status=Post.CurationStatus.DRAFT,
        ).delete()


@pytest.fixture(scope="session")
def browser(questions):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        yield browser
        browser.close()


@pytest.fixture(scope="session")
def auth_cookies(browser):
    context = browser.new_context(base_url=BASE_URL)
    try:
        login(context.new_page())
        return context.cookies()
    finally:
        context.close()


@pytest.fixture
def page(browser, request):
    context = browser.new_context(base_url=BASE_URL)
    # Choose necessary cookies before the first render so the banner can't cover controls.
    context.add_init_script("localStorage.setItem('analytic_cookies_consent', 'no')")
    context.tracing.start(screenshots=True, snapshots=True, sources=True)
    try:
        yield context.new_page()
    finally:
        context.tracing.stop(path=f"traces/{request.node.name}.zip")
        context.close()


@pytest.fixture
def authenticated_page(page, auth_cookies):
    page.context.add_cookies(auth_cookies)
    return page
