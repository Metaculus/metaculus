import re
from html import unescape

from django.utils.html import escape, strip_tags
from django.utils.safestring import SafeString, mark_safe
from markdown import markdown

from comments.utils import USERNAME_PATTERN


def remove_markdown(md: str, keep_newlines: bool = False) -> str:
    html = markdown(md)

    if keep_newlines:
        html = re.sub(r"</p\s*>", "\n\n", html, flags=re.I)
        html = re.sub(r"<br\s*/?>", "\n", html, flags=re.I)

    return strip_tags(html)


def beautify_mentions(text: str) -> str:
    return re.sub(r"@\((.*?)\)", r"@\1", text)


def _comment_plain_text(text: str) -> str:
    # remove_markdown leaves entities such as &amp; in place; decode them so the
    # text is truly plain
    return unescape(remove_markdown(text))


def _truncate_comment_preview(text: str, max_chars: int) -> str:
    preview = text[:max_chars] + "..." if len(text) > max_chars else text
    # Replace @(...) with @...
    return beautify_mentions(preview)


def generate_comment_preview_text(text: str, max_chars: int = 80) -> str:
    """
    Plain-text preview of a comment, for places that are not HTML, like email subjects.
    """

    return _truncate_comment_preview(_comment_plain_text(text), max_chars)


def generate_email_comment_preview_text(
    text: str, username: str = None, max_chars: int = 80
) -> tuple[SafeString, bool]:
    """
    Generate an HTML preview of email comment text with mention highlighting.
    """

    placeholder = "..."
    text = _comment_plain_text(text)

    # Find all matches and check for the username mention
    matches = list(re.finditer(USERNAME_PATTERN, text))
    mention_match = None

    if username:
        mention_match = next(
            (
                match
                for match in matches
                if match.group(1).strip("()").lower() == username.lower()
            ),
            None,
        )

    if not mention_match:
        return escape(_truncate_comment_preview(text, max_chars)), False

    mention = f"@{mention_match.group(1)}"

    # Mention found, create preview around the mention
    idx = mention_match.start()
    start = max(0, idx - max_chars // 2)
    end = min(len(text), idx + max_chars // 2 + len(mention))

    preview = text[start:end]
    if start > 0:
        preview = placeholder + preview
    if end < len(text):
        preview += placeholder

    # Highlight the mention in the escaped preview, so <b> is the only markup in it
    preview = escape(preview)
    escaped_mention = escape(mention)
    preview = preview.replace(escaped_mention, f"<b>{escaped_mention}</b>")
    # Replace @(...) with @...
    preview = beautify_mentions(preview)

    return mark_safe(preview), True


def _normalise_whitespace_keep_newlines(text: str) -> str:
    """
    Compress internal whitespace but *leave* `\n` tokens untouched.
    """
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    return "\n".join(lines).strip()


def generate_email_notebook_preview_text(
    text: str,
    max_words: int = 100,
) -> str:
    """
    Produce a preview of a Notebook/article body for e-mails.

    Parameters
    ----------
    text : str
        Raw markdown of the Notebook.
    max_words : int
        Number of *words* to keep (default 100).

    Returns
    -------
    (preview: str, truncated: bool)
    """

    # Decode entities (&nbsp;, &amp;, ...) left over after strip_tags — the email
    # template auto-escapes this text, so they would otherwise render literally.
    # Safe here only because this preview is NOT rendered with `| safe`.
    source = unescape(remove_markdown(text)).replace("\\", "")
    source = _normalise_whitespace_keep_newlines(source)

    # tokenize, *but* preserve newlines so paragraphs stay visible
    tokens = re.split(r"(\s+)", source)  # keeps whitespace tokens
    word_count = 0
    out_tokens = []

    for tok in tokens:
        if word_count >= max_words:
            break

        out_tokens.append(tok)
        if not tok.isspace():
            word_count += 1

    truncated = word_count < len([t for t in tokens if not t.isspace()])

    preview = "".join(out_tokens).rstrip()
    if truncated:
        preview += "..."

    return preview
