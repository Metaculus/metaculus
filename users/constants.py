from enum import StrEnum

from django.db import models

# Default number of bots a user may own. Lift per user via metadata["max_bots"].
DEFAULT_MAX_BOTS = 5

forbidden_usernames = [
    "anonymous",
    "moderator",
    "moderators",
    "predictor",
    "predictors",
    "admin",
    "admins",
    "curator",
    "curators",
]


class ReservedTermMatch(StrEnum):
    # Anywhere in the name, ignoring separators: "Meta-culus_fan"
    ANYWHERE = "anywhere"
    # As a word between separators or camelCase humps: "metac-gpt" and
    # "MetacGPT", but not "metacognition"
    WHOLE_WORD = "whole_word"
    # Only as a word between separators, for ordinary English words:
    # "radiant-ai", but not "RadiantSun" or "irradiant"
    SEPARATED_WORD = "separated_word"


# Metaculus product names that new usernames can't contain, so accounts aren't
# mistaken for official ones. Staff can still create such accounts (e.g. the
# metac- benchmark bots) via admin/shell.
reserved_username_terms = {
    "metaculus": ReservedTermMatch.ANYWHERE,
    "metacbot": ReservedTermMatch.ANYWHERE,
    "autocast": ReservedTermMatch.ANYWHERE,
    "futureeval": ReservedTermMatch.ANYWHERE,
    "minibench": ReservedTermMatch.ANYWHERE,
    "metac": ReservedTermMatch.WHOLE_WORD,
    "radiant": ReservedTermMatch.SEPARATED_WORD,
}


class ApiAccessTier(models.TextChoices):
    RESTRICTED = "restricted"
    BENCHMARKING = "benchmarking"
    UNRESTRICTED = "unrestricted"


class ApiForecastingAccess(models.TextChoices):
    # Account may submit forecasts via the API (bots, and humans who confirmed).
    ENABLED = "enabled"
    # Default for human accounts: API forecasting blocked, no prompt shown yet.
    DISABLED = "disabled"
    # Human account hit a blocked API forecast and must confirm; prompt is shown.
    PENDING = "pending"
