import re
import unicodedata

from users.constants import ReservedTermMatch, reserved_username_terms

SEPARATORS = re.compile(r"[._@+-]")
# Cyrillic letters that render like Latin ones
LOOKALIKE_LETTERS = str.maketrans("аеосіѕӏтмк", "aeocisltmk")
LOOKALIKE_DIGITS = {"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t"}
# Only between letters, so "metacu1us" folds but "radiant2" keeps its number
DIGIT_BETWEEN_LETTERS = re.compile(r"(?<=[a-z])[013457](?=[a-z])")


def canonicalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    text = text.translate(LOOKALIKE_LETTERS)
    text = DIGIT_BETWEEN_LETTERS.sub(
        lambda match: LOOKALIKE_DIGITS[match.group()], text
    )
    # "l", "i" and "1" look alike, so treat them as one letter
    return text.replace("l", "i")


def find_reserved_term(username: str) -> str | None:
    squashed = canonicalize(SEPARATORS.sub("", username))
    words = {
        canonicalize(word).strip("0123456789") for word in SEPARATORS.split(username)
    }

    for term, match in reserved_username_terms.items():
        canonical_term = canonicalize(term)

        if match == ReservedTermMatch.ANYWHERE and canonical_term in squashed:
            return term
        if match == ReservedTermMatch.WHOLE_WORD and canonical_term in words:
            return term

    return None
