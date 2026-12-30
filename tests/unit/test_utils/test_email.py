import pytest
from django.core import mail

from utils.email import send_email_with_template


@pytest.fixture(autouse=True)
def locmem_email_backend(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


@pytest.mark.parametrize(
    "subject",
    [
        "Comment report: user1 - First line\nSecond line",
        "Comment report: user1 - First line\r\nSecond line",
        "Comment report: user1 - First line\rSecond line",
        "  Comment report: user1 -\n\n First line \r\n\r\n Second line\n",
    ],
)
def test_send_email_with_template__subject_is_one_line(mocker, subject):
    render = mocker.patch("utils.email.render_to_string", return_value="<p>Body</p>")

    send_email_with_template(
        "user@metaculus.com", subject, "emails/any.html", use_async=False
    )

    assert len(mail.outbox) == 1
    expected = "Comment report: user1 - First line Second line"
    assert mail.outbox[0].subject == expected
    assert render.call_args.kwargs["context"]["email_subject"] == expected
