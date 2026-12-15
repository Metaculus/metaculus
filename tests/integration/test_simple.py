from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import Response, expect, sync_playwright


def is_open_binary_feed(response: Response) -> bool:
    url = urlsplit(response.url)
    params = parse_qs(url.query)
    return (
        url.path == "/api-proxy/posts/"
        and params.get("forecast_type") == ["binary"]
        and params.get("statuses") == ["open"]
    )


def setup_all(cls):
    cls.playwright = sync_playwright().start()
    cls.browser = cls.playwright.chromium.launch(headless=True)
    cls.context = cls.browser.new_context()
    cls.context.tracing.start(screenshots=True, snapshots=True, sources=True)


def teardown_all(cls):
    cls.context.tracing.stop(path="trace.zip")
    cls.browser.close()
    cls.playwright.stop()


class TestSimpleFunctionality:
    @classmethod
    def setup_class(cls):
        setup_all(cls)

    @classmethod
    def teardown_class(cls):
        teardown_all(cls)

    @classmethod
    def test_login(cls):
        context = cls.context
        page = context.new_page()
        page.on("console", lambda msg: print("[Browser console] ", msg.text))

        page.goto("http://localhost:3000/questions/")
        banner = page.get_by_role("banner")
        banner.get_by_role("button", name="Log in").click()

        username = "username_1"
        dialog = page.get_by_role("dialog")
        dialog.get_by_placeholder("username or email").fill(username)
        dialog.get_by_placeholder("password").fill("Test1234")
        dialog.get_by_role("button", name="Log in", exact=True).click()

        account = banner.get_by_role("button", name=username, exact=True)
        expect(account).to_be_visible()
        page.reload()
        expect(account).to_be_visible()

        banner.get_by_role("link", name="Questions").click()
        page.get_by_role("button", name="Filter").click()
        page.get_by_role("button", name="Binary", exact=True).click()

        # The feed request starts when Open is selected, before the popover closes.
        with page.expect_response(is_open_binary_feed) as feed:
            page.get_by_role("button", name="Open", exact=True).click()
            page.get_by_role("button", name="Done").click()

        response = feed.value
        assert response.ok, f"Filtered feed returned HTTP {response.status}"
        posts = response.json()["results"]
        assert posts, "Expected at least one open binary question"
        for post in posts:
            assert post["status"] == "open", f"Post {post['id']}"
            assert post["question"]["type"] == "binary", f"Post {post['id']}"

        main = page.get_by_role("main")
        expect(main.get_by_role("button", name="Binary", exact=True)).to_be_visible()
        expect(main.get_by_role("button", name="Open", exact=True)).to_be_visible()
        first_result = main.get_by_role("heading", name=posts[0]["title"], exact=True)
        expect(first_result).to_be_visible()
