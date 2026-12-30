from django.urls import path

from . import views

urlpatterns = [
    path("", views.fab_management_view, name="fab-management"),
    path(
        "commercial-bots/",
        views.commercial_bot_exclusions_view,
        name="fab-commercial-bots",
    ),
]
