import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from django.core.cache import cache

from utils import cache as cache_utils
from utils.cache import CacheNotReady, cached_singleton


class Source:
    def __init__(self, delay: float = 0):
        self.calls = 0
        self.delay = delay

    def load(self):
        self.calls += 1
        value = self.calls
        time.sleep(self.delay)
        return value


def make_cached(source: Source, timeout: int | None = 60):
    @cached_singleton(timeout=timeout)
    def get_value():
        return source.load()

    return get_value


def expire(cached):
    cache.delete(f"{cached.cache_key}:fresh")


@pytest.fixture
def source():
    return Source()


@pytest.fixture
def cached(source):
    cached = make_cached(source)
    cached.clear_cache()
    cache.delete(f"{cached.cache_key}:lock")
    yield cached
    cached.clear_cache()
    cache.delete(f"{cached.cache_key}:lock")


@pytest.fixture
def being_refreshed(cached):
    lock = cache.lock(f"{cached.cache_key}:lock", timeout=10)
    assert lock.acquire(blocking=False)
    yield
    lock.release()


def test_value_is_cached_until_it_expires(source, cached):
    assert [cached(), cached()] == [1, 1]
    expire(cached)
    assert [cached(), cached()] == [2, 2]


@pytest.mark.parametrize("value", [None, 0, []])
def test_empty_values_are_cached(source, cached, value, monkeypatch):
    calls = []
    monkeypatch.setattr(source, "load", lambda: calls.append(1) or value)
    assert [cached(), cached()] == [value, value]
    assert len(calls) == 1


def test_simultaneous_first_calls_compute_once(source, cached):
    source.delay = 0.3
    start = threading.Barrier(8)

    def call(_):
        start.wait()
        return cached()

    with ThreadPoolExecutor(8) as pool:
        assert list(pool.map(call, range(8))) == [1] * 8
    assert source.calls == 1


def test_expired_value_is_served_during_a_refresh(source, cached):
    cached()
    expire(cached)
    source.delay = 0.5

    with ThreadPoolExecutor(1) as pool:
        refresh = pool.submit(cached)
        while source.calls < 2:
            time.sleep(0.01)

        started = time.monotonic()
        assert cached() == 1
        assert time.monotonic() - started < 0.2
        assert refresh.result() == 2

    assert cached() == 2


def test_gives_up_when_there_is_no_value_yet(
    source, cached, being_refreshed, monkeypatch
):
    monkeypatch.setattr(cache_utils, "FIRST_VALUE_WAIT", 0.1)
    with pytest.raises(CacheNotReady) as error:
        cached()
    assert error.value.status_code == 503
    assert source.calls == 0


def test_returns_first_value_stored_while_waiting(
    source, cached, being_refreshed, monkeypatch
):
    monkeypatch.setattr(cache_utils, "FIRST_VALUE_WAIT", 0.3)
    with ThreadPoolExecutor(1) as pool:
        waiting = pool.submit(cached)
        time.sleep(0.1)
        cache.set(cached.cache_key, "first")
        assert waiting.result() == "first"
    assert source.calls == 0


def test_refresh_cache_recomputes_a_fresh_value(source, cached):
    cached()
    cached.refresh_cache()
    assert cached() == 2


def test_refresh_cache_is_skipped_when_already_running(source, cached, being_refreshed):
    cached.refresh_cache()
    assert source.calls == 0


def test_failed_refresh_can_be_retried(source, cached, monkeypatch):
    cached()
    expire(cached)
    with monkeypatch.context() as patch:
        patch.setattr(source, "load", lambda: 1 / 0)
        with pytest.raises(ZeroDivisionError):
            cached()
    assert cached() == 2


def test_refresh_that_outlives_the_lock_still_stores_its_value(
    source, cached, monkeypatch
):
    monkeypatch.setattr(cache_utils, "REFRESH_LOCK_TIMEOUT", 0.1)
    source.delay = 0.2
    assert [cached(), cached()] == [1, 1]


def test_value_without_timeout_never_expires(source, cached):
    cached = make_cached(source, timeout=None)
    assert [cached(), cached()] == [1, 1]
    assert cache.ttl(cached.cache_key) is None
    assert cache.ttl(f"{cached.cache_key}:fresh") is None
