import pytest
from rest_framework.exceptions import ValidationError

from users.serializers import validate_username
from users.services.username_scripts import mixes_scripts

LOOKALIKE_MIXES = [
    pytest.param("j\u043ehn_smith", id="cyrillic-o-in-latin"),
    pytest.param("Ben-W\u0456lson", id="ukrainian-i-in-latin"),
    pytest.param("\u0391lice", id="greek-alpha-in-latin"),
    pytest.param("p\u0430ypal_support", id="cyrillic-a-in-latin"),
    pytest.param(
        "\u0418\u0432\u0430\u043d\u03bf\u0432", id="greek-omicron-in-cyrillic"
    ),
    pytest.param("j\u1040hn_smith", id="myanmar-digit-zero-in-latin"),
    pytest.param("\uff2a\u043ehn", id="fullwidth-latin-with-cyrillic"),
]

SINGLE_SCRIPT_OR_ALLOWED_MIXES = [
    "иван_петров",
    "Δημήτρης",
    "張偉",
    "田中たろう",
    "佐々木",
    "ユーザー",
    "김철수",
    "user_日本",
    "José",
    "Zoë",
    "François",
    "Ivan2024",
    "ＪｏｈｎＳｍｉｔｈ",
    "田中Ｔａｒｏ",
    "علی۱۳۷۰",
]


@pytest.mark.parametrize("username", LOOKALIKE_MIXES)
def test_validate_username_rejects_mixed_scripts(username: str) -> None:
    with pytest.raises(ValidationError, match="different alphabets"):
        validate_username(username)


@pytest.mark.parametrize("username", SINGLE_SCRIPT_OR_ALLOWED_MIXES)
def test_validate_username_allows_single_script_names(username: str) -> None:
    assert validate_username(username)


@pytest.mark.parametrize(
    "username",
    [
        pytest.param("Jose\u0301", id="decomposed-e-acute"),
        pytest.param("Zoe\u0308", id="decomposed-e-diaeresis"),
        pytest.param("Franc\u0327ois", id="decomposed-c-cedilla"),
    ],
)
def test_mixes_scripts_ignores_decomposed_accents(username: str) -> None:
    assert not mixes_scripts(username)
