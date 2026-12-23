import unicodedata

# Unicode TR39 "Highly Restrictive": letters must come from one script, or from
# one of these sets that are normal in Japanese, Chinese and Korean writing.
ALLOWED_SCRIPT_SETS = (
    frozenset({"LATIN", "HAN", "HIRAGANA", "KATAKANA"}),
    frozenset({"LATIN", "HAN", "BOPOMOFO"}),
    frozenset({"LATIN", "HAN", "HANGUL"}),
)

# The stdlib has no Script property, so a character's script is the first word
# of its Unicode name ("CYRILLIC SMALL LETTER O" -> CYRILLIC), with these fixes
# for names that don't start with their script. Unknown words fail closed.
_NAME_PREFIX_TO_SCRIPT = {
    "CJK": "HAN",
    "IDEOGRAPHIC": "HAN",
    "KATAKANA-HIRAGANA": "KATAKANA",
    "HENTAIGANA": "HIRAGANA",
    "TURNED": "LATIN",
    "ARABIC-INDIC": "ARABIC",
    "EXTENDED": "ARABIC",
}
_SCRIPTLESS_NAME_PREFIXES = {"MODIFIER", "CARON"}


def _get_script(character: str) -> str | None:
    if character.isascii():
        return "LATIN" if character.isalpha() else None

    category = unicodedata.category(character)
    if not (category.startswith("L") or category == "Nd"):
        return None

    name_prefix = unicodedata.name(character, "UNNAMED").split(" ")[0]
    if name_prefix in _SCRIPTLESS_NAME_PREFIXES:
        return None
    return _NAME_PREFIX_TO_SCRIPT.get(name_prefix, name_prefix)


def get_scripts(username: str) -> set[str]:
    normalized = unicodedata.normalize("NFKC", username)
    return {script for character in normalized if (script := _get_script(character))}


def mixes_scripts(username: str) -> bool:
    scripts = get_scripts(username)
    return len(scripts) > 1 and not any(
        scripts <= allowed_set for allowed_set in ALLOWED_SCRIPT_SETS
    )
