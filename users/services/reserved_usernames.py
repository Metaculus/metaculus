import re
import unicodedata

from users.constants import ReservedTermMatch, reserved_username_terms

SEPARATORS = re.compile(r"[._@+-]")
CAMEL_CASE_BOUNDARY = re.compile(r"(?<=[a-z])(?=[A-Z])")
# Cyrillic, Greek and Armenian letters that render like Latin ones, and digits
# used as letters. "l", "i" and "1" all fold to "i".
LOOKALIKES = str.maketrans(
    "аеосіѕӏтмкαεικμνοτυս013457l",
    "aeocisitmkaeikmvotuuoieasti",
)


def canonicalize(text: str) -> str:
    return text.casefold().translate(LOOKALIKES)


def canonical_words(text: str) -> set[str]:
    words = set()

    for word in SEPARATORS.split(text):
        # An edge digit is either a letter ("radian7") or a number ("radiant2")
        words.add(canonicalize(word))
        words.add(canonicalize(word.strip("0123456789")))

    return words


def find_reserved_term(username: str) -> str | None:
    username = unicodedata.normalize("NFKC", username)
    squashed = canonicalize(SEPARATORS.sub("", username))
    separated_words = canonical_words(username)
    words = separated_words | canonical_words(CAMEL_CASE_BOUNDARY.sub("-", username))

    for term, (match, _) in reserved_username_terms.items():
        canonical_term = canonicalize(term)

        if (
            (match == ReservedTermMatch.ANYWHERE and canonical_term in squashed)
            or (match == ReservedTermMatch.WHOLE_WORD and canonical_term in words)
            or (
                match == ReservedTermMatch.SEPARATED_WORD
                and canonical_term in separated_words
            )
            or (match == ReservedTermMatch.EXACT and canonical_term == squashed)
        ):
            return term

    return None
