from enum import StrEnum

from django.db import models

# Default number of bots a user may own. Lift per user via metadata["max_bots"].
DEFAULT_MAX_BOTS = 5


class ReservedTermMatch(StrEnum):
    # Anywhere in the name, ignoring separators: "Meta-culus_fan"
    ANYWHERE = "anywhere"
    # As a word between separators or camelCase humps: "metac-gpt" and
    # "MetacGPT", but not "metacognition"
    WHOLE_WORD = "whole_word"
    # Only as a word between separators, for ordinary English words:
    # "radiant-ai", but not "RadiantSun" or "irradiant"
    SEPARATED_WORD = "separated_word"
    # Only as the whole name, ignoring separators: "An0nymous" and
    # "an-onymous", but not "anonymous-forecaster"
    EXACT = "exact"


class ReservedTermReason(StrEnum):
    PRODUCT_NAME = "product_name"
    STAFF_ROLE = "staff_role"
    RESERVED_NAME = "reserved_name"


# Words that new usernames can't contain, so accounts aren't mistaken for
# official or staff ones. Staff can still create such accounts (e.g. the metac-
# benchmark bots) via admin/shell.
reserved_username_terms = {
    "metaculus": (ReservedTermMatch.ANYWHERE, ReservedTermReason.PRODUCT_NAME),
    "metacbot": (ReservedTermMatch.ANYWHERE, ReservedTermReason.PRODUCT_NAME),
    "autocast": (ReservedTermMatch.ANYWHERE, ReservedTermReason.PRODUCT_NAME),
    "futureeval": (ReservedTermMatch.ANYWHERE, ReservedTermReason.PRODUCT_NAME),
    "minibench": (ReservedTermMatch.ANYWHERE, ReservedTermReason.PRODUCT_NAME),
    "metac": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.PRODUCT_NAME),
    "radiant": (ReservedTermMatch.SEPARATED_WORD, ReservedTermReason.PRODUCT_NAME),
    "admin": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "admins": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "moderator": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "moderators": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "curator": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "curators": (ReservedTermMatch.WHOLE_WORD, ReservedTermReason.STAFF_ROLE),
    "anonymous": (ReservedTermMatch.EXACT, ReservedTermReason.RESERVED_NAME),
    "predictor": (ReservedTermMatch.EXACT, ReservedTermReason.RESERVED_NAME),
    "predictors": (ReservedTermMatch.EXACT, ReservedTermReason.RESERVED_NAME),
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
