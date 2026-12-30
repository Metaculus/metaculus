from typing import Callable
from unittest.mock import patch

import dramatiq
import pytest
from authentication.models import ApiKey
from dramatiq.rate_limits.backends import StubBackend
from rest_framework.test import APIClient

from users.constants import ApiForecastingAccess
from users.models import User


@pytest.fixture(autouse=True)
def enable_db_access_for_all_tests(db):
    pass


@pytest.fixture(autouse=True, scope="session")
def in_memory_rate_limits():
    # Parallel workers create rows with the same IDs, so they'd wait on each other's
    # locks in a shared Redis
    backend = StubBackend()
    with patch("utils.dramatiq.get_redis_backend", lambda: backend):
        yield


@pytest.fixture
def broker(monkeypatch):
    broker = dramatiq.get_broker()
    broker.flush_all()

    # Deliver delayed messages right away, so tests don't sleep through the delay
    enqueue = broker.enqueue
    monkeypatch.setattr(
        broker, "enqueue", lambda message, *, delay=None: enqueue(message)
    )
    return broker


@pytest.fixture
def worker(broker):
    worker = dramatiq.Worker(broker, worker_timeout=100)
    worker.start()
    yield worker
    worker.stop()


@pytest.fixture
def await_queue(broker, worker):
    """
    Helper Fixture that waits for all the messages on the given queue to be processed
    https://dramatiq.io/reference.html#dramatiq.brokers.rabbitmq.RabbitmqBroker.join
    """

    def f():
        broker.join("default")
        worker.join()

    return f


@pytest.fixture
def user1() -> User:
    user, _ = User.objects.get_or_create(
        email="user@metaculus.com",
        username="user1",
        defaults={"api_forecasting_access": ApiForecastingAccess.ENABLED},
    )
    return user


@pytest.fixture
def user2() -> User:
    user, _ = User.objects.get_or_create(
        email="user-second@metaculus.com",
        username="user2",
        defaults={"api_forecasting_access": ApiForecastingAccess.ENABLED},
    )
    return user


@pytest.fixture
def user_admin() -> User:
    return User.objects.create(
        email="admin@metaculus.com",
        username="admin",
        is_superuser=True,
        api_forecasting_access=ApiForecastingAccess.ENABLED,
    )


@pytest.fixture
def metac_bot() -> User:
    return User.objects.create(
        email="metac-bot@metaculus.com",
        username="metac-test-bot",
        is_bot=True,
        bot_owner=None,
        metadata={"bot_details": {"metac_bot": True}},
        api_forecasting_access=ApiForecastingAccess.ENABLED,
    )


@pytest.fixture
def metac_bot_runner() -> User:
    return User.objects.create(
        email="metac-bot-runner@metaculus.com",
        username="metac-bot-runner",
        metadata={"can_act_as_metac_bots": True},
    )


@pytest.fixture
def create_client_for_user() -> Callable[[User | None], APIClient]:
    def f(user: User | None = None) -> APIClient:
        client = APIClient()

        if user:
            token = ApiKey.objects.create(user=user)
            client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        return client

    return f


@pytest.fixture()
def anon_client(
    create_client_for_user: Callable[[User | None], APIClient],
) -> APIClient:
    return create_client_for_user(None)


@pytest.fixture
def user1_client(
    create_client_for_user: Callable[[User | None], APIClient], user1: User
) -> APIClient:
    return create_client_for_user(user1)


@pytest.fixture
def user2_client(
    create_client_for_user: Callable[[User | None], APIClient], user2: User
) -> APIClient:
    return create_client_for_user(user2)


@pytest.fixture
def user_admin_client(
    create_client_for_user: Callable[[User | None], APIClient], user_admin: User
) -> APIClient:
    return create_client_for_user(user_admin)


@pytest.fixture
def metac_bot_runner_client(
    create_client_for_user: Callable[[User | None], APIClient],
    metac_bot_runner: User,
) -> APIClient:
    return create_client_for_user(metac_bot_runner)
