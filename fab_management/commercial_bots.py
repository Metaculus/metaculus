import difflib
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from scoring.constants import ExclusionStatuses
from scoring.models import MedalExclusionRecord
from users.models import User

SIMILAR_NAME_CUTOFF = 0.75
MAX_SIMILAR_NAMES = 3


class MatchStatus(StrEnum):
    MATCHED = "matched"
    EMAIL_DIFFERS = "email_differs"
    NAME_NOT_FOUND = "name_not_found"
    NO_MATCH = "no_match"
    ALREADY_EXCLUDED = "already_excluded"
    UNREADABLE = "unreadable"

    @property
    def label(self) -> str:
        return MATCH_STATUS_DISPLAY[self][0]

    @property
    def tone(self) -> str:
        return MATCH_STATUS_DISPLAY[self][1]


MATCH_STATUS_DISPLAY: dict[MatchStatus, tuple[str, str]] = {
    MatchStatus.MATCHED: ("Matched", "success"),
    MatchStatus.EMAIL_DIFFERS: ("Email differs", "warning"),
    MatchStatus.NAME_NOT_FOUND: ("Bot name not found", "warning"),
    MatchStatus.NO_MATCH: ("No match", "error"),
    MatchStatus.ALREADY_EXCLUDED: ("Already excluded", "muted"),
    MatchStatus.UNREADABLE: ("Couldn't read line", "error"),
}


@dataclass
class PastedRow:
    line_number: int
    email: str
    bot_name: str
    raw_text: str


@dataclass
class BotCandidate:
    bot: User
    reason: str
    already_excluded: bool


@dataclass
class RowMatch:
    row: PastedRow
    status: MatchStatus
    candidates: list[BotCandidate] = field(default_factory=list)
    selected_bot_id: int | None = None


def parse_pasted_rows(pasted_text: str) -> list[PastedRow]:
    """Reads 'email, bot username' lines in either column order, tab- or comma-separated."""
    rows = []
    for line_number, line in enumerate(pasted_text.splitlines(), start=1):
        if not line.strip():
            continue
        separator = "\t" if "\t" in line else ","
        cells = [cell.strip() for cell in line.split(separator) if cell.strip()]
        emails = [cell for cell in cells if "@" in cell]
        names = [cell for cell in cells if "@" not in cell]
        if not emails and any(cell.lower() == "email" for cell in cells):
            continue
        if len(cells) != 2 or len(emails) != 1:
            rows.append(PastedRow(line_number, "", "", line.strip()))
            continue
        rows.append(PastedRow(line_number, emails[0], names[0], line.strip()))
    return rows


def account_emails_for_bot(bot: User) -> set[str]:
    emails = {bot.email}
    if bot.bot_owner:
        emails.add(bot.bot_owner.email)
    return {email.lower() for email in emails if email}


def get_commercially_excluded_bot_ids() -> set[int]:
    return set(
        MedalExclusionRecord.objects.filter(
            Q(end_time__isnull=True) | Q(end_time__gt=timezone.now()),
            exclusion_type=MedalExclusionRecord.ExclusionTypes.COMMERCIAL_BOT,
            project__isnull=True,
            leaderboard__isnull=True,
        ).values_list("user_id", flat=True)
    )


def _bots_owned_by(accounts: list[User]) -> list[User]:
    bots = []
    for account in accounts:
        if account.is_bot:
            if account.is_active:
                bots.append(account)
            continue
        bots.extend(
            User.objects.filter(bot_owner=account, is_bot=True, is_active=True)
            .select_related("bot_owner")
            .order_by("-is_primary_bot", "username")
        )
    return bots


class RowMatcher:
    def __init__(self) -> None:
        self.excluded_bot_ids = get_commercially_excluded_bot_ids()
        self._lowercase_bot_names: dict[str, str] | None = None

    def match(self, row: PastedRow) -> RowMatch:
        if not row.email:
            return RowMatch(row, MatchStatus.UNREADABLE)

        bot_by_name = (
            User.objects.filter(is_bot=True, username__iexact=row.bot_name)
            .select_related("bot_owner")
            .first()
        )
        if bot_by_name and row.email.lower() in account_emails_for_bot(bot_by_name):
            if bot_by_name.id in self.excluded_bot_ids:
                return RowMatch(
                    row,
                    MatchStatus.ALREADY_EXCLUDED,
                    [self._candidate(bot_by_name, "Name and email match")],
                )
            return RowMatch(
                row,
                MatchStatus.MATCHED,
                [self._candidate(bot_by_name, "Name and email match")],
                selected_bot_id=bot_by_name.id,
            )

        candidates: list[BotCandidate] = []
        if bot_by_name:
            candidates.append(self._candidate(bot_by_name, "Name matches"))
        email_accounts = list(User.objects.filter(email__iexact=row.email))
        for bot in _bots_owned_by(email_accounts):
            candidates.append(self._candidate(bot, "Email matches"))
        if not bot_by_name:
            owner_accounts = list(
                User.objects.filter(is_bot=False, username__iexact=row.bot_name)
            )
            for bot in _bots_owned_by(owner_accounts):
                candidates.append(self._candidate(bot, "Owner's username matches"))
            for bot in self._similar_named_bots(row.bot_name):
                candidates.append(self._candidate(bot, "Similar name"))
        candidates = _dedupe_candidates(candidates)

        if bot_by_name:
            status = MatchStatus.EMAIL_DIFFERS
        elif candidates:
            status = MatchStatus.NAME_NOT_FOUND
        else:
            status = MatchStatus.NO_MATCH
        return RowMatch(row, status, candidates)

    def _candidate(self, bot: User, reason: str) -> BotCandidate:
        return BotCandidate(bot, reason, bot.id in self.excluded_bot_ids)

    def _similar_named_bots(self, bot_name: str) -> list[User]:
        if self._lowercase_bot_names is None:
            self._lowercase_bot_names = {
                username.lower(): username
                for username in User.objects.filter(
                    is_bot=True, is_active=True
                ).values_list("username", flat=True)
            }
        close_names = difflib.get_close_matches(
            bot_name.lower(),
            self._lowercase_bot_names.keys(),
            n=MAX_SIMILAR_NAMES,
            cutoff=SIMILAR_NAME_CUTOFF,
        )
        usernames = [self._lowercase_bot_names[name] for name in close_names]
        bots_by_username = {
            bot.username: bot
            for bot in User.objects.filter(username__in=usernames).select_related(
                "bot_owner"
            )
        }
        return [
            bots_by_username[name] for name in usernames if name in bots_by_username
        ]


def _dedupe_candidates(candidates: list[BotCandidate]) -> list[BotCandidate]:
    by_bot_id: dict[int, BotCandidate] = {}
    for candidate in candidates:
        existing = by_bot_id.get(candidate.bot.id)
        if existing:
            existing.reason = f"{existing.reason}, {candidate.reason.lower()}"
        else:
            by_bot_id[candidate.bot.id] = candidate
    return list(by_bot_id.values())


def match_pasted_rows(pasted_text: str) -> list[RowMatch]:
    matcher = RowMatcher()
    return [matcher.match(row) for row in parse_pasted_rows(pasted_text)]


@dataclass
class ExclusionResult:
    created: list[User] = field(default_factory=list)
    already_excluded: list[User] = field(default_factory=list)


def create_commercial_exclusions(
    bot_ids_with_form_emails: list[tuple[int, str]],
    start_time: datetime,
    added_by: User,
) -> ExclusionResult:
    result = ExclusionResult()
    excluded_bot_ids = get_commercially_excluded_bot_ids()
    bots_by_id = User.objects.in_bulk(
        [bot_id for bot_id, _ in bot_ids_with_form_emails]
    )
    with transaction.atomic():
        for bot_id, form_email in bot_ids_with_form_emails:
            bot = bots_by_id.get(bot_id)
            if not bot or not bot.is_bot:
                raise ValueError(f"User {bot_id} is not a bot")
            if bot.id in excluded_bot_ids:
                result.already_excluded.append(bot)
                continue
            MedalExclusionRecord.objects.create(
                user=bot,
                exclusion_type=MedalExclusionRecord.ExclusionTypes.COMMERCIAL_BOT,
                exclusion_status=ExclusionStatuses.EXCLUDE_PRIZE_ONLY,
                start_time=start_time,
                notes=(
                    f"Commercial bot from the FutureEval participation form "
                    f"(form email: {form_email}). Added by {added_by.username}."
                ),
            )
            excluded_bot_ids.add(bot.id)
            result.created.append(bot)
    return result
