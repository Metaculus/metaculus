import json

import httpx
import pytest
from asgiref.sync import async_to_sync

from utils import serper_google, translation


@pytest.fixture()
def fake_api(monkeypatch):
    requests, replies = [], []

    def handle(request):
        requests.append(request)
        return replies.pop(0)

    for module in (serper_google, translation):
        monkeypatch.setattr(
            module,
            "get_async_http_client",
            lambda timeout: httpx.AsyncClient(transport=httpx.MockTransport(handle)),
        )
    monkeypatch.setattr(translation, "get_and_cache_sa_info", lambda: ("token", "proj"))
    return requests, replies


def test_google_translate(fake_api):
    requests, replies = fake_api
    replies += [
        httpx.Response(200, json={"languages": [{"languageCode": "zh-CN"}]}),
        httpx.Response(
            200, json={"translations": [{"translatedText": "a &amp; b<br>c"}]}
        ),
        httpx.Response(403, text="denied"),
    ]

    assert async_to_sync(translation.agoogle_translate_detect_language)("x") == "zh"
    translate = async_to_sync(translation.agoogle_translate_text)
    assert translate("en", "es", "a & b\nc") == "a & b\nc"
    with pytest.raises(Exception, match="denied"):
        translate("en", "es", "x")

    assert requests[1].headers["Authorization"] == "Bearer token"
    assert json.loads(requests[1].content)["contents"] == "a & b<br>c"


def test_google_search(fake_api, settings):
    settings.SERPER_API_KEY = "key"
    requests, replies = fake_api
    replies.append(
        httpx.Response(
            200,
            json={
                "organic": [
                    {"link": "https://www.metaculus.com/questions/12/x/"},
                    {"link": "https://example.com/questions/13/"},
                ]
            },
        )
    )

    assert list(async_to_sync(serper_google.get_google_search_results)("q")) == [12]
    assert requests[0].headers["X-API-KEY"] == "key"
    assert json.loads(requests[0].content)["q"] == "site:metaculus.com q"
