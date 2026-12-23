from rest_framework.test import APIClient
from social_core.backends.google import GoogleOAuth2

from authentication.services.common import get_tokens_for_user
from tests.unit.test_auth.factories import open_tournament_post
from tests.unit.test_users.factories import factory_user


def test_bearer_header_is_not_passed_to_the_pipeline(mocker):
    signed_in = factory_user(is_active=True)
    provider_user = factory_user(is_active=True)
    provider_user.is_new = True
    complete = mocker.patch.object(GoogleOAuth2, "complete", return_value=provider_user)

    client = APIClient()
    client.credentials(
        HTTP_AUTHORIZATION=f"Bearer {get_tokens_for_user(signed_in)['access']}"
    )
    response = client.post(
        "/api/auth/social/google-oauth2/",
        {
            "code": "code",
            "redirect_uri": "http://localhost:3000/accounts/social/google-oauth2",
        },
        format="json",
    )

    assert response.status_code == 200
    assert complete.call_args.kwargs["user"] is None
    assert response.data["is_new_account"] is True
    assert response.data["action_result"] is None


def test_reports_first_project_forecast(mocker, anon_client):
    post = open_tournament_post()
    mocker.patch.object(
        GoogleOAuth2, "complete", return_value=factory_user(is_active=True)
    )

    response = anon_client.post(
        "/api/auth/social/google-oauth2/",
        {
            "code": "code",
            "redirect_uri": "http://localhost:3000/accounts/social/google-oauth2",
            "gated_action": {
                "type": "forecast",
                "payload": [{"question": post.question_id, "probability_yes": 0.6}],
            },
        },
        format="json",
    )

    assert response.data["action_result"] == {
        "first_forecast_project_ids": [post.default_project_id]
    }
