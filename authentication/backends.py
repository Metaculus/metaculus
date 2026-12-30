from django.contrib.auth import user_logged_in
from django.contrib.auth.backends import ModelBackend

from users.models import User


class AuthLoginBackend(ModelBackend):
    """
    Auth backend that allows to authenticate via email or username as login
    """

    @classmethod
    def find_user(cls, login=None):
        # An email match takes priority over a username match
        return (
            User.objects.filter(email__iexact=login).first()
            or User.objects.filter(username__iexact=login).first()
        )

    def authenticate(self, request, login=None, password=None, **kwargs):
        if not login:
            return None

        user = self.find_user(login=login)

        if user and user.check_password(password) and self.user_can_authenticate(user):
            user_logged_in.send(sender=user.__class__, request=request, user=user)

            return user
