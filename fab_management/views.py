import traceback
from collections import Counter
from datetime import date, datetime, time, timezone as dt_timezone

from django.contrib import messages
from django.contrib.admin.views.decorators import staff_member_required
from django.core.exceptions import PermissionDenied
from django.http import HttpRequest, HttpResponse
from django.shortcuts import render
from django.urls import reverse
from django.utils import timezone

from comments.services.common import get_publishable_bot_private_comments
from comments.tasks import job_publish_bot_private_comments
from projects.models import Project
from scoring.models import MedalExclusionRecord

from .commercial_bots import (
    MatchStatus,
    create_commercial_exclusions,
    match_pasted_rows,
    parse_pasted_rows,
)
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


@staff_member_required
def commercial_bot_exclusions_view(request: HttpRequest) -> HttpResponse:
    if not request.user.has_perm("scoring.add_medalexclusionrecord"):
        raise PermissionDenied
    pasted_rows = request.POST.get("pasted_rows", "")
    start_date = request.POST.get("start_date") or timezone.now().date().isoformat()
    context = {
        "pasted_rows": pasted_rows,
        "start_date": start_date,
        "exclusions_url": reverse("admin:scoring_medalexclusionrecord_changelist")
        + f"?exclusion_type={MedalExclusionRecord.ExclusionTypes.COMMERCIAL_BOT}",
    }
    action_name = request.POST.get("action_name")

    if action_name == "create":
        selected_bot_ids: dict[int, str] = {}
        try:
            for row in parse_pasted_rows(pasted_rows):
                bot_id = request.POST.get(f"bot_for_line_{row.line_number}")
                if bot_id:
                    selected_bot_ids.setdefault(int(bot_id), row.email)
            start_time = datetime.combine(
                date.fromisoformat(start_date), time.min, tzinfo=dt_timezone.utc
            )
            result = create_commercial_exclusions(
                list(selected_bot_ids.items()), start_time, request.user
            )
        except ValueError as error:
            messages.error(request, f"Nothing was saved: {error}")
            return render(request, "commercial_bot_exclusions.html", context=context)
        if result.created:
            plural = "" if len(result.created) == 1 else "s"
            messages.success(
                request,
                f"Excluded {len(result.created)} commercial bot{plural} from prizes: "
                + ", ".join(bot.username for bot in result.created)
                + ". Leaderboards show this after their next update.",
            )
        if result.already_excluded:
            messages.warning(
                request,
                "Skipped bots that were already excluded: "
                + ", ".join(bot.username for bot in result.already_excluded),
            )
        if not selected_bot_ids:
            messages.warning(request, "No bots were selected, so nothing changed.")
        context["pasted_rows"] = ""
    elif action_name == "review":
        matches = match_pasted_rows(pasted_rows)
        status_counts = Counter(match.status for match in matches)
        context["matches"] = matches
        context["status_summary"] = [
            (status, status_counts[status])
            for status in MatchStatus
            if status_counts[status]
        ]

    return render(request, "commercial_bot_exclusions.html", context=context)
