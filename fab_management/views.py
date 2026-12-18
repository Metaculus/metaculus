import traceback

from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.shortcuts import render

from comments.services.common import get_publishable_bot_private_comments
from comments.tasks import job_publish_bot_private_comments
from projects.models import Project

from .utils import submit_questions

CURRENT_AIB_TOURNAMENT_ID = 32721


@staff_member_required
def fab_management_view(request):
    if request.method == "POST":
        submit_messages = []
        try:
            tournament_id = request.POST["tournament_id"]
            action_name = request.POST.get("action_name")

            saved_context = {"tournament_id": tournament_id}
            match action_name:
                case "submit_dry":
                    doc_id = request.POST["doc_id"]
                    sheet_name = request.POST["sheet_name"]
                    rows_range = request.POST["rows_range"]
                    submit_messages = submit_questions(
                        doc_id,
                        sheet_name,
                        tournament_id,
                        True,
                        rows_range,
                    )
                    saved_context = {
                        **saved_context,
                        **{
                            k: request.POST[k]
                            for k in [
                                "doc_id",
                                "sheet_name",
                                "rows_range",
                                "tournament_id",
                            ]
                        },
                    }
                case "submit":
                    doc_id = request.POST["doc_id"]
                    sheet_name = request.POST["sheet_name"]
                    rows_range = request.POST["rows_range"]
                    submit_messages = submit_questions(
                        doc_id,
                        sheet_name,
                        tournament_id,
                        False,
                        rows_range,
                    )
                case "publish_comments":
                    tournament = Project.objects.get(pk=tournament_id)
                    count = get_publishable_bot_private_comments(tournament).count()
                    job_publish_bot_private_comments.send(tournament.id)
                    messages.info(
                        request,
                        f"Publishing {count} bot (🤖) private notes from questions with CP visible in the background",
                    )

        except Exception as e:
            error_message = str(e)
            exception_type = type(e).__name__
            traceback_details = traceback.format_exc()
            messages.error(
                request,
                f" Exception thrown: {error_message} : {exception_type}: {traceback_details}",
            )

        for msg_type, msg in submit_messages:
            if msg_type == "info":
                messages.info(request, msg)
            else:
                messages.error(request, msg)

        return render(request, "fab_management.html", context=saved_context)

    page_context = {"tournament_id": CURRENT_AIB_TOURNAMENT_ID}
    return render(request, "fab_management.html", context=page_context)
