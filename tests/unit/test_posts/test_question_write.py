import pytest
from rest_framework import status
from rest_framework.reverse import reverse

from posts.models import Post
from projects.models import ProjectUserPermission
from projects.permissions import ObjectPermission
from projects.services.common import get_site_main_project
from questions.models import Question
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_questions.factories import (
    create_question,
    factory_group_of_questions,
)


@pytest.fixture(params=["question", "group"])
def is_group(request):
    return request.param == "group"


@pytest.fixture
def create_post_with(user1_client, is_group):
    """Creates a numeric question through the API, on its own or in a group"""

    def f(**kwargs):
        question = {
            "title": "Question",
            "label": "Question",
            "type": "numeric",
            "scaling": {"range_min": 1, "range_max": 100, "zero_point": None},
            "inbound_outcome_count": 200,
            **kwargs,
        }
        content = (
            {"group_of_questions": {"questions": [question]}}
            if is_group
            else {"question": question}
        )
        return user1_client.post(
            reverse("post-create"),
            {
                "title": "Post",
                "default_project": get_site_main_project().pk,
                **content,
            },
            format="json",
        )

    return f


@pytest.fixture
def draft_question(user1, is_group):
    question = create_question(
        question_type=Question.QuestionType.NUMERIC,
        range_min=1,
        range_max=100,
        zero_point=None,
        inbound_outcome_count=200,
    )
    factory_post(
        author=user1,
        curation_status=Post.CurationStatus.DRAFT,
        **(
            {"group_of_questions": factory_group_of_questions(questions=[question])}
            if is_group
            else {"question": question}
        ),
    )
    question.refresh_from_db()
    return question


@pytest.fixture
def update_question(user1_client, draft_question, is_group):
    """Updates the title of `draft_question` and the given fields through the API"""

    def f(**kwargs):
        question = {"title": "Edited", **kwargs}
        content = (
            {
                "group_of_questions": {
                    "questions": [{"id": draft_question.id, **question}]
                }
            }
            if is_group
            else {"question": question}
        )
        return user1_client.put(
            reverse("post-update", kwargs={"pk": draft_question.get_post().pk}),
            content,
            format="json",
        )

    return f


class TestScaling:
    valid = pytest.mark.parametrize("zero_point", [None, 0, 0.99, 101, -1000])
    invalid = pytest.mark.parametrize(
        "question_type, range_min, range_max, zero_point, error",
        [
            ("numeric", 1, 100, 1, "Zero Point must be outside"),
            ("numeric", 1, 100, 50, "Zero Point must be outside"),
            ("numeric", 1, 100, 100, "Zero Point must be outside"),
            # Empty range
            ("numeric", 5, 5, 0, "can't be displayed"),
            # Too far from the range
            ("numeric", 1, 100, -1e300, "can't be displayed"),
            # Range too large
            ("numeric", -1e308, 1e308, None, "can't be displayed"),
            # After the year 9999
            ("date", 0, 1e12, None, "can't be displayed"),
        ],
    )

    @valid
    def test_create(self, create_post_with, zero_point):
        response = create_post_with(
            scaling={"range_min": 1, "range_max": 100, "zero_point": zero_point}
        )

        assert response.status_code == status.HTTP_201_CREATED
        assert Question.objects.get().zero_point == zero_point

    @invalid
    def test_create__invalid(
        self, create_post_with, question_type, range_min, range_max, zero_point, error
    ):
        response = create_post_with(
            type=question_type,
            scaling={
                "range_min": range_min,
                "range_max": range_max,
                "zero_point": zero_point,
            },
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert error in response.data["non_field_errors"][0]
        assert not Question.objects.exists()
        assert not Post.objects.exists()

    @valid
    def test_update(self, draft_question, update_question, zero_point):
        response = update_question(
            scaling={"range_min": 1, "range_max": 100, "zero_point": zero_point}
        )

        assert response.status_code == status.HTTP_200_OK
        draft_question.refresh_from_db()
        assert draft_question.zero_point == zero_point

    @invalid
    def test_update__invalid(
        self,
        draft_question,
        update_question,
        question_type,
        range_min,
        range_max,
        zero_point,
        error,
    ):
        # The type is left out, so the stored one has to be used
        Question.objects.filter(pk=draft_question.pk).update(type=question_type)

        response = update_question(
            scaling={
                "range_min": range_min,
                "range_max": range_max,
                "zero_point": zero_point,
            }
        )

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert error in response.data["non_field_errors"][0]
        draft_question.refresh_from_db()
        assert (draft_question.range_min, draft_question.range_max) == (1, 100)
        assert draft_question.title != "Edited"


class TestInboundOutcomeCount:
    @pytest.mark.parametrize("count, is_accepted", [(401, True), (402, False)])
    def test_create(self, create_post_with, count, is_accepted):
        response = create_post_with(inbound_outcome_count=count)

        assert (response.status_code == status.HTTP_201_CREATED) == is_accepted
        assert Question.objects.exists() == is_accepted

    @pytest.mark.parametrize("count, is_accepted", [(401, True), (402, False)])
    def test_update(self, draft_question, update_question, count, is_accepted):
        response = update_question(
            scaling={"range_min": 1, "range_max": 100}, inbound_outcome_count=count
        )

        assert (response.status_code == status.HTTP_200_OK) == is_accepted
        draft_question.refresh_from_db()
        assert draft_question.inbound_outcome_count == (count if is_accepted else 200)


class TestQuestionWeight:
    invalid = pytest.mark.parametrize("weight", [-1, -0.01, 1.01, 2])

    @pytest.fixture
    def set_role(self, user1):
        def f(permission: ObjectPermission):
            ProjectUserPermission.objects.create(
                user=user1, project=get_site_main_project(), permission=permission
            )

        return f

    @pytest.mark.parametrize("weight", [0, 0.5, 1])
    def test_admin(
        self, create_post_with, draft_question, update_question, set_role, weight
    ):
        set_role(ObjectPermission.ADMIN)

        response = create_post_with(question_weight=weight)
        assert response.status_code == status.HTTP_201_CREATED
        created = Question.objects.exclude(pk=draft_question.pk).get()
        assert created.question_weight == weight

        response = update_question(question_weight=weight)
        assert response.status_code == status.HTTP_200_OK
        draft_question.refresh_from_db()
        assert draft_question.question_weight == weight

    # The author of the post in both cases
    @pytest.mark.parametrize(
        "role", [ObjectPermission.FORECASTER, ObjectPermission.CURATOR]
    )
    def test_ignored_for_others(
        self, create_post_with, draft_question, update_question, set_role, role
    ):
        set_role(role)

        response = create_post_with(question_weight=0.5)
        assert response.status_code == status.HTTP_201_CREATED
        created = Question.objects.exclude(pk=draft_question.pk).get()
        assert created.question_weight == 1

        response = update_question(question_weight=0.5)
        assert response.status_code == status.HTTP_200_OK
        draft_question.refresh_from_db()
        assert draft_question.title == "Edited"
        assert draft_question.question_weight == 1

    @invalid
    def test_create__invalid(self, create_post_with, set_role, weight):
        set_role(ObjectPermission.ADMIN)

        response = create_post_with(question_weight=weight)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "question_weight" in str(response.data)
        assert not Question.objects.exists()

    @invalid
    def test_update__invalid(self, draft_question, update_question, set_role, weight):
        set_role(ObjectPermission.ADMIN)

        response = update_question(question_weight=weight)

        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "question_weight" in str(response.data)
        draft_question.refresh_from_db()
        assert draft_question.question_weight == 1

    def test_update__keeps_stored_weight(self, draft_question, update_question):
        Question.objects.filter(pk=draft_question.pk).update(question_weight=2)

        response = update_question()

        assert response.status_code == status.HTTP_200_OK
        draft_question.refresh_from_db()
        assert draft_question.title == "Edited"
        assert draft_question.question_weight == 2
