from functools import cache
from ssl import SSLContext

import httpx


@cache
def _get_ssl_context() -> SSLContext:
    # ~10 ms of CPU to build; httpx builds one per client by default
    return httpx.create_ssl_context()


def get_async_http_client(timeout: float) -> httpx.AsyncClient:
    return httpx.AsyncClient(verify=_get_ssl_context(), timeout=timeout)
