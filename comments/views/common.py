from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response

from comments.constants import CommentReportType
from comments.models import (
    Comment,
    CommentVote,
    CommentsOfTheWeekEntry,
)
from comments.serializers.common import (
    CommentWriteSerializer,
    OldAPICommentWriteSerializer,
    serialize_comment,
    serialize_comment_many,
    CommentFilterSerializer,
    serialize_comments_of_the_week_many,
)
from comments.services.common import (
    get_comment_permission_for_user,
    set_comment_excluded_from_week_top,
    create_comment,
    perform_create_comment,
    pin_comment,
    unpin_comment,
    soft_delete_comment,
    update_comment,
    vote_comment,
    toggle_cmm,
    get_publishable_bot_private_comments,
)
from comments.services.feed import get_comments_feed
from comments.services.text_archive import get_full_text
from comments.tasks import job_publish_bot_private_comments
from notifications.services import send_comment_report_notification_to_staff
from posts.models import Post
from posts.services.common import get_post_permission_for_user
from projects.models import Project
from projects.permissions import ObjectPermission
from users.models import User
from utils.paginator import LimitOffsetPagination, CountlessLimitOffsetPagination


class RootCommentsPagination(LimitOffsetPagination):
    """
    Paginates by Root comments and includes all child comments
    """

    total_count: int

    def paginate_queryset(self, queryset, request, view=None):
        # All comments from the queryset
        self.total_count = self.get_count(queryset)

        root_qs = queryset.filter(root__isnull=True)

        # Fetches only root comments
        root_objects = super().paginate_queryset(root_qs, request, view=view)

        # Re-apply filter to the original queryset
        # To keep original ordering
        paginated_data = list(
            queryset.filter(
                Q(root__in=root_objects) | Q(pk__in=[x.pk for x in root_objects])
            )
        )

        return paginated_data

    def get_paginated_response(self, data):
        return Response(
            {
                "total_count": self.total_count,
                "count": self.count,
                "next": self.get_next_link(),
                "previous": self.get_previous_link(),
                "results": data,
            }
        )


@api_view(["GET"])
@permission_classes([AllowAny])
def comments_list_api_view(request: Request):
    comments = Comment.objects.all()
    use_root_comments_pagination = serializers.BooleanField(
        allow_null=True
    ).run_validation(request.query_params.get("use_root_comments_pagination"))

    # Validate query parameters using the serializer
    filters_serializer = CommentFilterSerializer(data=request.query_params)
    filters_serializer.is_valid(raise_exception=True)

    validated_data = filters_serializer.validated_data

    # Filter the queryset using the service function
    comments = get_comments_feed(comments, user=request.user, **validated_data)

    paginator = (
        RootCommentsPagination()
        if use_root_comments_pagination
        else CountlessLimitOffsetPagination()
    )
    paginated_comments = paginator.paginate_queryset(comments.only("pk"), request)

    data = serialize_comment_many(
        paginated_comments, request.user, with_key_factors=True, request=request
    )

    return paginator.get_paginated_response(data)


@api_view(["POST"])
def comment_delete_api_view(request: Request, pk: int):
    comment = get_object_or_404(Comment, pk=pk)

    if comment.author_id != request.user.id and not request.user.is_staff:
        raise PermissionDenied("You do not have permission to delete this comment.")

    soft_delete_comment(comment)

    return Response({}, status=status.HTTP_200_OK)


@api_view(["POST"])
@transaction.atomic
def comment_create_api_view(request: Request):
    user: User = request.user
    # Posts and parent comments the user can't view fail like missing ones
    serializer = CommentWriteSerializer(data=request.data, context={"user": user})
    serializer.is_valid(raise_exception=True)

    new_comment = perform_create_comment(user=user, **serializer.validated_data)

    return Response(
        serialize_comment_many([new_comment], with_key_factors=True)[0],
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def comment_edit_api_view(request: Request, pk: int):
    # Small validation
    comment = get_object_or_404(Comment, pk=pk)
    text = serializers.CharField().run_validation(request.data.get("text"))
    include_forecast = serializers.BooleanField(
        required=False, allow_null=True
    ).run_validation(request.data.get("include_forecast"))

    if not (comment.author == request.user):
        raise PermissionDenied("You do not have permission to edit this comment.")

    post = comment.on_post
    forecast = None

    if include_forecast and not comment.included_forecast and post and post.question_id:
        active_time = comment.created_at
        question = post.question

        # If question was closed, take the forecast active on the date of closure
        if question.actual_close_time and question.actual_close_time <= timezone.now():
            active_time = question.actual_close_time

        forecast = (
            question.user_forecasts.filter(author=comment.author)
            .filter_active_at(active_time)
            .order_by("-start_time")
            .first()
        )

    update_comment(comment, text, included_forecast=forecast)
    comment.refresh_from_db()

    return Response(serialize_comment(comment), status=status.HTTP_200_OK)


@api_view(["POST"])
def comment_vote_api_view(request: Request, pk: int):
    comment = get_object_or_404(Comment, pk=pk)
    user: User = request.user

    permission = get_post_permission_for_user(comment.on_post, user=user)
    ObjectPermission.can_view(permission, raise_exception=True)

    if comment.author_id == user.id:
        raise ValidationError("You can not vote your own comment.")

    direction = serializers.ChoiceField(
        required=False, allow_null=True, choices=CommentVote.VoteDirection.choices
    ).run_validation(request.data.get("vote"))

    score = vote_comment(comment, user, direction)

    return Response({"score": score})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def comment_toggle_cmm_view(request, pk=int):
    enabled = request.data.get("enabled", False)
    comment = get_object_or_404(Comment, pk=pk)

    permission = get_post_permission_for_user(comment.on_post, user=request.user)
    ObjectPermission.can_view(permission, raise_exception=True)

    result = toggle_cmm(comment, request.user, enabled)

    if result is None:
        return Response(
            {"error": "Already set as changed my mind"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(status=status.HTTP_200_OK)


@api_view(["POST"])
def comment_report_api_view(request, pk=int):
    comment = get_object_or_404(Comment, pk=pk)
    post = comment.on_post

    permission = get_post_permission_for_user(post, user=request.user)
    ObjectPermission.can_view(permission, raise_exception=True)

    reason = serializers.ChoiceField(choices=CommentReportType.choices).run_validation(
        request.data.get("reason")
    )

    send_comment_report_notification_to_staff(comment, reason, request.user)

    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
@permission_classes([AllowAny])
def comment_detail_api_view(request: Request, pk: int):
    """
    Returns a single comment with its untruncated text, reading the text back
    from the archive if it has been moved out of the database.
    """

    comment = get_object_or_404(Comment, pk=pk)

    # Staff read any comment, deleted or private. Archiving would otherwise
    # take away the only view they had of a bot's full text:
    # `get_comment_permission_for_user` resolves every private comment to no
    # permission but the author's, and the row itself now holds only a stub.
    is_staff = request.user.is_staff or request.user.is_superuser

    if not is_staff:
        permission = get_comment_permission_for_user(comment, user=request.user)
        ObjectPermission.can_view(permission, raise_exception=True)

        if comment.is_soft_deleted:
            # Mirrors the comment serializer, which never exposes deleted text
            raise PermissionDenied("This comment has been deleted.")

    text = get_full_text(comment)

    if text is None:
        raise NotFound("The archived text of this comment could not be retrieved.")

    data = serialize_comment_many([comment], request.user, with_key_factors=True)[0]
    # The serializer reads the row, which holds only a stub once the comment is
    # archived, and blanks the text of deleted comments that only staff reach
    # here.
    data["text"] = text

    return Response(data)


@api_view(["POST"])
def comment_create_oldapi_view(request: Request):
    """
    This has to respond to requests of this form:
    response = requests.post(
         f"metaculus.com/api2/comments/",
         json={
             "comment_text": comment_text,
             "submit_type": "N",
             "include_latest_prediction": True,
             "question": question_id,
         },
         **AUTH_HEADERS,
     )
    """
    user = request.user
    serializer = OldAPICommentWriteSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    on_post = serializer.validated_data["question"]
    is_private = serializer.validated_data.get("submit_type") == "N"
    included_forecast = serializer.validated_data.pop("include_latest_prediction", None)
    text = serializer.validated_data["comment_text"]

    permission = get_post_permission_for_user(on_post, user=user)
    ObjectPermission.can_comment(permission, raise_exception=True)

    forecast = (
        (
            on_post.question.user_forecasts.filter(author_id=user.id)
            .order_by("-start_time")
            .first()
        )
        if included_forecast
        else None
    )

    new_comment = create_comment(
        on_post=on_post,
        is_private=is_private,
        included_forecast=forecast,
        user=user,
        text=text,
    )

    return Response(serialize_comment(new_comment), status=status.HTTP_201_CREATED)


@api_view(["POST"])
def comment_toggle_pin_view(request: Request, pk: int):
    pin = serializers.BooleanField(allow_null=True).run_validation(
        request.data.get("pin")
    )

    comment = get_object_or_404(Comment, pk=pk)

    permission = get_post_permission_for_user(comment.on_post, user=request.user)
    ObjectPermission.can_pin_comment(permission, raise_exception=True)

    # The response carries the comment text, and a private comment is only
    # visible to its author, whatever their role on the post
    comment_permission = get_comment_permission_for_user(comment, user=request.user)
    ObjectPermission.can_view(comment_permission, raise_exception=True)

    if pin:
        pin_comment(comment)
    else:
        unpin_comment(comment)

    return Response(serialize_comment(comment))


@api_view(["GET"])
@permission_classes([AllowAny])
def comments_of_week_view(request: Request):
    user = request.user
    # Parse and validate the start_date query parameter
    week_start_date = serializers.DateField(input_formats=["%Y-%m-%d"]).run_validation(
        request.query_params.get("start_date")
    )

    # Admins can see all top (max 18) candidates for the weekly top comments
    top_comments_of_week_entries = CommentsOfTheWeekEntry.objects.filter(
        week_start_date=week_start_date,
        comment__is_private=False,
        comment__is_soft_deleted=False,
        comment__on_post__in=Post.objects.filter_permission(
            user=user if user.is_authenticated else None
        ),
    ).order_by("-score", "comment__created_at")

    # Users only see the top 6 comments which are not excluded
    if not (user.is_staff or user.is_superuser):
        top_comments_of_week_entries = top_comments_of_week_entries.filter(
            excluded=False
        )[:6]

    return Response(serialize_comments_of_the_week_many(top_comments_of_week_entries))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def comment_set_excluded_from_week_top_view(request: Request, pk: int):
    comment = get_object_or_404(Comment, pk=pk)
    excluded = serializers.BooleanField(allow_null=False).run_validation(
        request.data.get("excluded")
    )

    set_comment_excluded_from_week_top(comment, excluded=excluded)
    return Response(status=status.HTTP_200_OK)


@api_view(["POST"])
@permission_classes([IsAdminUser])
def publish_project_bot_comments_api_view(request: Request, project_id: int):
    project = get_object_or_404(Project, pk=project_id)
    # A bulk publish can outlast the request timeout, so it runs in the
    # background; the count is how many comments it is about to publish.
    published_count = get_publishable_bot_private_comments(project).count()
    job_publish_bot_private_comments.send(project.id)

    return Response(
        {"published_count": published_count}, status=status.HTTP_202_ACCEPTED
    )
