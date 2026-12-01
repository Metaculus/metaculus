import pickle
import time
import zlib
from collections import defaultdict
from typing import Callable, Iterable

from django.core.cache import cache
from django.db import transaction
from django.db.models import DEFERRED, Min
from django.utils import timezone

from questions.models import AggregateForecast, Question
from .common import get_questions_cutoff

TTL_SECONDS = 6 * 3600
FIELDS = [f.attname for f in AggregateForecast._meta.concrete_fields]
# A model change starts fresh keys
SCHEMA = zlib.crc32(",".join(FIELDS).encode())


def _version_key(question_id: int) -> str:
    return f"aggregates:version:{question_id}"


def bump_version(question_id: int) -> None:
    # Before commit, a reader could store the old rows under the new version
    transaction.on_commit(
        lambda: cache.set(_version_key(question_id), time.time_ns(), TTL_SECONDS),
        robust=True,
    )


def _pack(forecast: AggregateForecast) -> tuple:
    # A deferred field is stored as ...
    return tuple(forecast.__dict__.get(field, ...) for field in FIELDS)


def _unpack(values: tuple) -> AggregateForecast:
    return AggregateForecast.from_db(
        "default", FIELDS, [DEFERRED if value is ... else value for value in values]
    )


def _dump(entry: tuple) -> bytes:
    return zlib.compress(pickle.dumps(entry, pickle.HIGHEST_PROTOCOL))


def _load(data: bytes | None) -> tuple:
    return pickle.loads(zlib.decompress(data)) if data else (None, None, None)


def get_cached_aggregated_forecasts(
    fetch: Callable[..., dict[Question, list[AggregateForecast]]],
    questions: Iterable[Question],
    group_cutoff: int = None,
    include_cp_history: bool = False,
) -> dict[Question, list[AggregateForecast]]:
    """
    fetch(questions) with each question's forecasts cached
    until its version changes or its next row starts
    """

    since = timezone.now()
    questions = list(questions)
    with_history = set()
    if include_cp_history:
        with_history = set(get_questions_cutoff(questions, group_cutoff=group_cutoff))
    keys = {}
    for q in questions:
        kind = "history" if q in with_history else "latest"
        # The default method decides which rows the default queryset returns
        method = q.default_aggregation_method
        keys[q] = (
            _version_key(q.pk),
            f"aggregates:{SCHEMA}:{kind}:{method}:{q.pk}",
        )
    stored = cache.get_many([key for pair in keys.values() for key in pair])
    # Set before the rows are read, so a build during the read outdates them
    new_versions = {
        version_key: time.time_ns()
        for version_key, _ in keys.values()
        if version_key not in stored
    }
    if new_versions:
        cache.set_many(new_versions, TTL_SECONDS)
        stored |= new_versions

    forecasts, misses = defaultdict(list), []
    for q, (version_key, rows_key) in keys.items():
        version, rows, valid_until = _load(stored.get(rows_key))
        if version != stored[version_key] or (valid_until and valid_until <= since):
            misses.append(q)
        elif rows:
            forecasts[q] = [_unpack(row) for row in rows]

    if misses:
        for history in (False, True):
            to_fetch = [q for q in misses if (q in with_history) == history]
            if to_fetch:
                forecasts |= fetch(to_fetch, include_cp_history=history)
        next_starts = dict(
            AggregateForecast.objects.filter(question__in=misses, start_time__gt=since)
            .values_list("question_id")
            .annotate(Min("start_time"))
        )
        entries = {}
        for q in misses:
            version_key, rows_key = keys[q]
            entries[rows_key] = _dump(
                (
                    stored[version_key],
                    [_pack(forecast) for forecast in forecasts.get(q, [])],
                    next_starts.get(q.pk),
                )
            )
        cache.set_many(entries, TTL_SECONDS)

    return forecasts
