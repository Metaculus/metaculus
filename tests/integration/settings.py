from metaculus_web import settings
from metaculus_web.settings import *  # noqa: F403

# These browser journeys verify synchronous writes. Keep background jobs such
# as embedding a new draft for search from reaching external services in CI.
DRAMATIQ_BROKER = {
    **settings.DRAMATIQ_BROKER,
    "BROKER": "dramatiq.brokers.stub.StubBroker",
    "OPTIONS": {},
}
