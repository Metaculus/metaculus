from urllib.parse import urlencode

from playwright.sync_api import Page, expect

from tests.integration.auth import USERNAME, login


def test_login_and_logout(page):
    login(page)
    banner = page.get_by_role("banner")
    account = banner.get_by_role("button", name=USERNAME, exact=True)
    page.reload()
    expect(account).to_be_visible()
    account.click()
    page.get_by_role("menuitem", name="Log Out").click()
    sign_in = banner.get_by_role("button", name="Log in")
    page.wait_for_url("/")
    page.goto("/questions/")
    expect(sign_in).to_be_visible()
    expect(account).to_have_count(0)


def test_filter_questions(page, questions):
    query = urlencode({"ids": [post.pk for post in questions]}, doseq=True)
    page.goto(f"/questions/?{query}")
    main = page.get_by_role("main")
    headings = main.get_by_role("heading", level=4)
    expect(headings).to_have_count(3)
    for post in questions:
        expect(main.get_by_role("heading", name=post.title, exact=True)).to_be_visible()
    page.get_by_role("button", name="Filter").click()
    page.get_by_role("button", name="Binary", exact=True).click()
    expect(headings).to_have_count(2)
    expect(
        main.get_by_role("heading", name=questions.open_numeric.title)
    ).to_have_count(0)
    page.get_by_role("button", name="Open", exact=True).click()
    page.get_by_role("button", name="Done").click()
    expect(main.get_by_role("button", name="Binary", exact=True)).to_be_visible()
    expect(main.get_by_role("button", name="Open", exact=True)).to_be_visible()
    expect(headings).to_have_text([questions.open_binary.title])


def test_submit_update_and_withdraw_prediction(authenticated_page, questions):
    page = authenticated_page
    page.goto(f"/questions/{questions.open_binary.pk}/")
    slider = page.get_by_role("slider")
    predict = page.get_by_role("button", name="Predict", exact=True)
    withdraw = page.get_by_role("button", name="Withdraw", exact=True)
    for percent in (37, 68):
        expect(slider).to_be_enabled()
        slider.click()
        probability = page.get_by_label("Enter probability")
        probability.fill(str(percent))
        probability.press("Enter")
        predict.click()
        expect(
            page.get_by_role("heading", name=f"You predicted {percent}%")
        ).to_be_visible()
        page.reload()
        expect(slider).to_have_text(f"{percent}%")
        expect(page.get_by_role("button", name="Reaffirm")).to_be_visible()
        expect(withdraw).to_be_visible()

    withdraw.click()
    page.get_by_role("dialog").get_by_role("button", name="Withdraw").click()
    withdrawn = page.get_by_text("Your prediction was withdrawn")
    expect(withdrawn).to_be_visible()
    page.reload()
    expect(withdrawn).to_be_visible()
    expect(withdraw).to_have_count(0)
    expect(predict).to_be_visible()


def test_post_and_edit_comment(authenticated_page, questions):
    page = authenticated_page
    page.goto(f"/questions/{questions.open_binary.pk}/#comments")
    original = "I expect a good outcome given the recent successful launches."
    updated = "I expect a successful launch because the final checks passed."
    editor = page.locator("[contenteditable=true]")
    editor.click()
    page.keyboard.insert_text(original)
    page.get_by_role("button", name="Submit", exact=True).click()
    comment = page.locator('[id^="comment-"]').filter(has_text=original)
    expect(comment).to_be_visible()
    page.reload()
    comment.get_by_role("button", name="menu", exact=True).click()
    page.get_by_role("menuitem", name="Edit").click()
    edit = page.locator('[id^="comment-"] [contenteditable=true]')
    edit.press("ControlOrMeta+a")
    page.keyboard.insert_text(updated)
    page.get_by_role("button", name="Save", exact=True).click()
    expect(edit).to_have_count(0)
    edited = page.locator('[id^="comment-"]').filter(has_text=updated)
    expect(edited).to_be_visible()
    page.reload()
    expect(edited).to_be_visible()
    expect(comment).to_have_count(0)


def fill_markdown_field(page: Page, name: str, text: str):
    # Editors load independently. Each one updates its own named form control.
    field = page.locator(f'textarea[name="{name}"]')
    editor = field.locator("..").get_by_role("textbox", name="editable markdown")
    editor.click()
    page.keyboard.insert_text(text)
    expect(field).to_have_value(text)


def test_create_binary_question_draft(authenticated_page, draft_title):
    page = authenticated_page
    page.goto("/questions/create/question/?type=binary")
    background = "The test flight is scheduled for this year."
    criteria = "Resolves Yes if the flight launches before the end of this year."
    fill_markdown_field(page, "description", background)
    fill_markdown_field(page, "resolution_criteria", criteria)
    page.locator("input[name=title]").fill(draft_title)
    page.locator("input[name=short_title]").fill("Test flight this year?")
    page.get_by_role("button", name="create question").click()
    title = page.get_by_role("heading", name=draft_title)
    expect(title).to_be_visible()
    page.reload()
    expect(title).to_be_visible()
    expect(
        page.get_by_role("heading", name="Your submission is now a Draft.")
    ).to_be_visible()
    expect(page.get_by_text(criteria)).to_be_visible()
    page.get_by_role("button", name="Background Info").click()
    expect(page.get_by_text(background)).to_be_visible()
    expect(page.get_by_role("button", name="Submit for review")).to_be_enabled()
