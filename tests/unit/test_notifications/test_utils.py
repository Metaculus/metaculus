import pytest

from notifications.utils import (
    generate_comment_preview_text,
    generate_email_comment_preview_text,
    generate_email_notebook_preview_text,
)


@pytest.mark.parametrize(
    "message,username,expected_preview,expected_found_mention",
    [
        [
            "There are many variations of passages of Lorem Ipsum available, but the majority have suffered alteration "
            "in some form, by injected humour, or randomised words which don't look even slightly believable.",
            None,
            "There are many variations of passages of Lorem Ipsum available, but the majority...",
            False,
        ],
        [
            (
                "There are many variations of passages @username of Lorem Ipsum available, but the majority "
                "have suffered alteration in some form, by injected humour, "
                "or randomised words which don't look even slightly believable."
            ),
            "username",
            (
                "There are many variations of passages <b>@username</b> of Lorem Ipsum available, but the major..."
            ),
            True,
        ],
        [
            (
                "There are many variations of passages of Lorem Ipsum available, but the majority "
                "have suffered alteration in some form, @username by injected humour, "
                "or randomised words which don't look even slightly believable."
            ),
            "username",
            (
                "... have suffered alteration in some form, <b>@username</b> "
                "by injected humour, or randomised words..."
            ),
            True,
        ],
        [
            (
                "There are many variations of passages @(username) of Lorem Ipsum available, but the majority "
                "have suffered alteration in some form, by injected humour, "
                "or randomised words which don't look even slightly believable."
            ),
            "username",
            (
                "There are many variations of passages <b>@username</b> of Lorem Ipsum available, but the major..."
            ),
            True,
        ],
        # Mention of other users
        [
            (
                "There are many variations of passages @(username2) of Lorem Ipsum available, but the majority "
                "have suffered alteration in some form, by injected humour, "
                "or randomised words which don't look even slightly believable."
            ),
            "username",
            (
                "There are many variations of passages @username2 of Lorem Ipsum available, but..."
            ),
            False,
        ],
    ],
)
def test_generate_email_comment_preview_text(
    message, username, expected_preview, expected_found_mention
):
    preview, found_mention = generate_email_comment_preview_text(message, username)

    assert preview == expected_preview
    assert found_mention == expected_found_mention


@pytest.mark.parametrize(
    "message,username,expected_preview",
    [
        # Markup that survives markdown + strip_tags must not reach the email as HTML
        [
            "<div>\n<script><</script>img src=x onerror=alert(1)//\n</div>",
            None,
            "\n&lt;img src=x onerror=alert(1)//\n",
        ],
        [
            "@alice look\n\n<div>\n<script><</script>img src=x onerror=alert(1)//\n</div>",
            "alice",
            "<b>@alice</b> look\n\n&lt;img src=x onerror=alert(1)//\n",
        ],
        # Characters are escaped exactly once
        ["Johnson & Johnson's", None, "Johnson &amp; Johnson&#x27;s"],
        ["`<b>`", None, "&lt;b&gt;"],
    ],
)
def test_generate_email_comment_preview_text_escapes_html(
    message, username, expected_preview
):
    preview, _ = generate_email_comment_preview_text(message, username)

    assert preview == expected_preview


def test_generate_comment_preview_text_is_plain_text():
    assert (
        generate_comment_preview_text("Johnson & Johnson's `<b>` @(user)")
        == "Johnson & Johnson's <b> @user"
    )


@pytest.mark.parametrize(
    "markdown_text,expected_preview",
    [
        # HTML entities from the notebook editor must be decoded, not shown literally
        # &nbsp; decodes to U+00A0 (non-breaking space), not a regular space
        [
            "Building on the previous&nbsp;Respiratory Outlook initiatives",
            "Building on the previous\xa0Respiratory Outlook initiatives",
        ],
        ["Johnson &amp; Johnson vaccine", "Johnson & Johnson vaccine"],
        ["Numbers &gt; words", "Numbers > words"],
        # Raw markup typed by the author stays literal (template auto-escapes it)
        ["a &lt;b&gt; tag", "a <b> tag"],
    ],
)
def test_generate_email_notebook_preview_text_decodes_entities(
    markdown_text, expected_preview
):
    assert generate_email_notebook_preview_text(markdown_text) == expected_preview
