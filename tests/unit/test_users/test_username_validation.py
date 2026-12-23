import pytest
from rest_framework.exceptions import ValidationError

from users.models import User
from users.serializers import validate_username
from users.services.reserved_usernames import find_reserved_term


@pytest.mark.parametrize(
    "username,term",
    [
        ("Metaculus", "metaculus"),
        ("metaculus_bot", "metaculus"),
        ("Meta-Culus", "metaculus"),
        ("metacu1us", "metaculus"),
        ("M3tacu1us-Fan", "metaculus"),
        ("Metaculu5", "metaculus"),
        ("Меtaculus", "metaculus"),  # Cyrillic "М" and "е"
        ("Μetacυlυs", "metaculus"),  # Greek "Μ" and "υ"
        ("metacuӏus", "metaculus"),  # Cyrillic palochka for "l"
        ("Ｍｅｔａｃｕｌｕｓ", "metaculus"),  # full-width
        ("metac-gpt", "metac"),
        ("METAC-gpt-5", "metac"),
        ("MetacGPT", "metac"),
        ("MetaC-gpt", "metac"),
        ("mEtAc-gpt-5", "metac"),
        ("my-metac-bot", "metacbot"),
        ("metac", "metac"),
        ("metac2", "metac"),
        ("m3tac1_ai", "metac"),
        ("MetacBot", "metacbot"),
        ("AutocastFan", "autocast"),
        ("auto.cast", "autocast"),
        ("4utocast", "autocast"),
        ("radiant-ai", "radiant"),
        ("Radiant", "radiant"),
        ("Radiant2", "radiant"),
        ("Radian7", "radiant"),
        ("rad1ant_bot", "radiant"),
        ("FutureEval_Bot", "futureeval"),
        ("future-eval-bot", "futureeval"),
        ("MiniBench-Bot", "minibench"),
    ],
)
def test_find_reserved_term_catches_product_names(username: str, term: str) -> None:
    assert find_reserved_term(username) == term


@pytest.mark.parametrize(
    "username",
    [
        "metacognition_bot",
        "MetaCognition",
        "metacritic",
        "Metacarpal",
        "irradiance",
        "irradiant",
        "RadiantSun",
        "radiantly",
        "CalibratedAugur",
        "meta_forecaster",
    ],
)
def test_find_reserved_term_allows_ordinary_words(username: str) -> None:
    assert find_reserved_term(username) is None


@pytest.mark.parametrize("username", ["metac-gpt-5", "Metaculus", "radiant-ai"])
def test_validate_username_rejects_product_names(username: str) -> None:
    with pytest.raises(ValidationError, match="Metaculus product names"):
        validate_username(username)


@pytest.mark.parametrize("username", ["metacognition_bot", "RadiantSun"])
def test_validate_username_allows_near_misses(username: str) -> None:
    assert validate_username(username) == username


def test_validate_username_checks_and_returns_the_normalized_name() -> None:
    # Full-width letters NFKC-normalize to ASCII when the user is created
    with pytest.raises(ValidationError, match="not allowed"):
        validate_username("Ａｄｍｉｎ")

    assert validate_username("Ｆｏｒｅｃａｓｔｅｒ") == "Forecaster"


def test_orm_can_create_reserved_username() -> None:
    user = User.objects.create_user(username="metac-shell-bot", email="m@example.com")

    assert user.username == "metac-shell-bot"
