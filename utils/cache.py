import functools
import hashlib
import json
import logging
from contextlib import contextmanager, suppress
from typing import Callable, Iterator, Protocol, TypeVar

from django.core.cache import cache
from django.db.models import Model
from django.utils.encoding import force_str
from redis.exceptions import LockError
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)

# How long an expired value is kept, so it can be served during a refresh
STALE_TIMEOUT = 60 * 60 * 24 * 7
# Lets another process take over if the one refreshing the value was killed.
# Matches the default time limit of dramatiq tasks.
REFRESH_LOCK_TIMEOUT = 60 * 10
# How long to wait for another process to compute the very first value
FIRST_VALUE_WAIT = 5

T = TypeVar("T")


class CachedFunction(Protocol[T]):
    cache_key: str

    def __call__(self) -> T: ...

    def clear_cache(self) -> None: ...

    def refresh_cache(self) -> None: ...


class CacheNotReady(APIException):
    status_code = 503
    default_detail = "This data is being prepared. Please try again later."
    default_code = "cache_not_ready"


@contextmanager
def _refresh_lock(cache_key: str, wait: float = 0) -> Iterator[bool]:
    lock = cache.lock(f"{cache_key}:lock", timeout=REFRESH_LOCK_TIMEOUT)
    acquired = lock.acquire(blocking=wait > 0, blocking_timeout=wait)
    try:
        yield acquired
    finally:
        if acquired:
            # The lock is no longer ours if the refresh outlived its timeout
            with suppress(LockError):
                lock.release()


def cached_singleton(
    timeout: int | None = None,
) -> Callable[[Callable[[], T]], CachedFunction[T]]:
    """
    Decorator for caching the result of a zero-argument function.

    Only one process computes the value at a time. Meanwhile, everyone else gets
    the previous value. If there is none yet, they wait briefly and then get
    `CacheNotReady`, which DRF views return as a 503.

    Usage:
        @cached_singleton(timeout=3600)
        def get_expensive_data() -> list[int]:
            return compute()

        get_expensive_data()              # get or set cache (returns list[int])
        get_expensive_data.clear_cache()  # clear cached value
        get_expensive_data.refresh_cache() # recompute, unless already in progress
        get_expensive_data.cache_key      # the Redis key (str)
    """

    def decorator(fn: Callable[[], T]) -> CachedFunction[T]:
        cache_key = f"cached_singleton:{fn.__module__}.{fn.__qualname__}"
        fresh_key = f"{cache_key}:fresh"

        def compute() -> T:
            result = fn()
            cache.set(
                cache_key, result, None if timeout is None else timeout + STALE_TIMEOUT
            )
            cache.set(fresh_key, True, timeout)
            return result

        @functools.wraps(fn)
        def wrapper(*args, **kwargs) -> T:
            if args or kwargs:
                raise TypeError(
                    f"{fn.__qualname__}() is a cached zero-argument function "
                    f"and does not accept arguments"
                )

            cached = cache.get_many([cache_key, fresh_key])
            if len(cached) == 2:
                return cached[cache_key]

            has_value = cache_key in cached
            with _refresh_lock(
                cache_key, wait=0 if has_value else FIRST_VALUE_WAIT
            ) as acquired:
                if acquired:
                    # Another process may have finished right before we got the lock
                    latest = cache.get_many([cache_key, fresh_key])
                    return latest[cache_key] if len(latest) == 2 else compute()

            if not has_value:
                # It may have been stored while we waited
                cached = cache.get_many([cache_key])
            if cache_key not in cached:
                raise CacheNotReady()
            return cached[cache_key]

        def clear_cache() -> None:
            cache.delete_many([cache_key, fresh_key])

        def refresh_cache() -> None:
            with _refresh_lock(cache_key) as acquired:
                if acquired:
                    compute()

        wrapper.clear_cache = clear_cache
        wrapper.refresh_cache = refresh_cache
        wrapper.cache_key = cache_key

        return wrapper

    return decorator


def cache_get_or_set(key, f: Callable, version: int = None, **kwargs):
    # Try to get the result from the cache
    result = cache.get(key, version=version)

    if not result:
        result = f()
        cache.set(key, result, version=version, **kwargs)

    return result


def _default_key(func_name: str) -> Callable:
    def f(obj, *args, **kwargs):
        ident = (
            f"{obj._meta.label}:{obj.pk}" if isinstance(obj, Model) else force_str(obj)
        )
        ctx = hashlib.md5(
            json.dumps([args, kwargs], default=force_str, sort_keys=True).encode()
        ).hexdigest()
        return f"{func_name}:{ident}:{ctx}"

    return f


def cache_per_object(
    key_builder: Callable | None = None,  # ← was “callable | None”
    *,
    timeout: int | None = None,
):
    def decorator(fn):
        fqfn = f"{fn.__module__}.{fn.__qualname__}"

        @functools.wraps(fn)
        def wrapper(objects, *args, **kwargs) -> dict:
            kb = key_builder or _default_key(fqfn)

            objs = list(objects)
            keys = [kb(o, *args, **kwargs) for o in objs]
            cached = cache.get_many(keys)

            hits, misses, miss_keys = {}, [], {}
            for o, k in zip(objs, keys):
                if k in cached:
                    hits[o] = cached[k]
                else:
                    misses.append(o)
                    miss_keys[o] = k

            if misses:
                fresh = fn(misses, *args, **kwargs)
                cache.set_many({miss_keys[o]: v for o, v in fresh.items()}, timeout)
                hits.update(fresh)

            return hits

        return wrapper

    return decorator
