from playwright.sync_api import Page, expect

USERNAME = "username_1"


def login(page: Page):
    page.goto("/questions/")
    banner = page.get_by_role("banner")
    banner.get_by_role("button", name="Log in").click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_placeholder("username or email").fill(USERNAME)
    dialog.get_by_placeholder("password").fill("Test1234")
    dialog.get_by_role("button", name="Log in", exact=True).click()
    expect(banner.get_by_role("button", name=USERNAME, exact=True)).to_be_visible()
