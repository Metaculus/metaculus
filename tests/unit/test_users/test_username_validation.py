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
        ("admin", "admin"),
        ("Site-Admin", "admin"),
        ("adm1n", "admin"),
        ("Admin2", "admin"),
        ("SiteAdmins", "admins"),
        ("curator_bot", "curator"),
        ("ModeratorTeam", "moderator"),
        ("An0nymous", "anonymous"),
        ("an-onymous", "anonymous"),
        ("Ｐｒｅｄｉｃｔｏｒ", "predictor"),  # full-width
        ("predict0r", "predictor"),
        ("Predictors", "predictors"),
    ],
)
def test_find_reserved_term_catches_reserved_words(username: str, term: str) -> None:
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
        "badminton",
        "moderation_fan",
        "procurator",
        "administrator",
        "anonymous-forecaster",
        "SuperPredictor",
        "predictor_bot",
    ],
)
def test_find_reserved_term_allows_ordinary_words(username: str) -> None:
    assert find_reserved_term(username) is None


@pytest.mark.parametrize("username", ["metac-gpt-5", "Metaculus", "radiant-ai"])
def test_validate_username_rejects_product_names(username: str) -> None:
    with pytest.raises(ValidationError, match="Metaculus product names"):
        validate_username(username)


@pytest.mark.parametrize("username", ["Site-Admin", "adm1n", "ModeratorTeam"])
def test_validate_username_rejects_staff_roles(username: str) -> None:
    with pytest.raises(ValidationError, match="mistaken for Metaculus staff"):
        validate_username(username)


@pytest.mark.parametrize("username", ["anonymous", "An0nymous", "predict0r"])
def test_validate_username_rejects_reserved_names(username: str) -> None:
    with pytest.raises(ValidationError, match="This username is reserved"):
        validate_username(username)


# The last one is a full-width @, which NFKC-normalizes to a plain one
@pytest.mark.parametrize("username", ["jane@example.com", "jane@home", "jane＠home"])
def test_validate_username_rejects_at_signs(username: str) -> None:
    with pytest.raises(ValidationError, match="Usernames can't contain @"):
        validate_username(username)


@pytest.mark.parametrize(
    "username", ["metacognition_bot", "RadiantSun", "badminton", "SuperPredictor"]
)
def test_validate_username_allows_near_misses(username: str) -> None:
    assert validate_username(username) == username


def test_validate_username_checks_and_returns_the_normalized_name() -> None:
    # Full-width letters NFKC-normalize to ASCII when the user is created
    with pytest.raises(ValidationError, match="mistaken for Metaculus staff"):
        validate_username("Ａｄｍｉｎ")

    assert validate_username("Ｆｏｒｅｃａｓｔｅｒ") == "Forecaster"


def test_orm_can_create_reserved_username() -> None:
    user = User.objects.create_user(username="metac-shell-bot", email="m@example.com")

    assert user.username == "metac-shell-bot"
