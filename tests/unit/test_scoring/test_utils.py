from datetime import timedelta
from decimal import Decimal

import pytest  # noqa
from django.utils import timezone

from comments.models import CommentVote
from projects.models import Project
from questions.models import Question
from questions.services.common import create_question
from scoring.constants import ExclusionStatuses, LeaderboardScoreTypes, ScoreTypes
from scoring.models import Leaderboard, LeaderboardEntry, MedalExclusionRecord, Score
from scoring.serializers import LeaderboardEntrySerializer
from scoring.utils import (
    assign_confidence_intervals_,
    assign_exclusions_,
    assign_prize_percentages_,
    assign_prizes_,
    assign_ranks_,
    generate_comment_insight_leaderboard_entries,
    generate_entries_from_scores,
    generate_question_writing_leaderboard_entries,
    get_contribution_comment_insight,
    update_project_leaderboard,
)
from tests.unit.test_comments.factories import factory_comment
from tests.unit.test_posts.factories import factory_post
from tests.unit.test_projects.factories import factory_project
from tests.unit.test_questions.factories import (
    factory_forecast,
    factory_group_of_questions,
)
from tests.unit.test_scoring.factories import factory_score
from tests.unit.test_users.factories import factory_user


class TestScoringUtilsHelpers:
    @pytest.mark.parametrize(
        "entry_takes, minimum_prize_percent, expected",
        [
            ([], 0, []),
            ([6, 3, 1], 0, [0.6, 0.3, 0.1]),
            ([6, 3, 1], 0.25, [2 / 3, 1 / 3, 0]),
            ([6, 3, 1], 0.50, [1, 0, 0]),
            ([6, 3, 1, 0], 0, [0.6, 0.3, 0.1, 0]),
            ([6, 3, 1, 0, -1], 0, [0.6, 0.3, 0.1, 0, 0]),
            ([6, 3, 1, 0, -1], 0.25, [2 / 3, 1 / 3, 0, 0, 0]),
            ([0.90, 0.049, 0.041, 0.01], 0.05, [0.90 / 0.949, 0.049 / 0.949, 0, 0]),
        ],
    )
    def test_prize_percentages(self, entry_takes, minimum_prize_percent, expected):
        entries = [LeaderboardEntry(take=take) for take in entry_takes]
        assign_prize_percentages_(entries, minimum_prize_percent)
        for entry, expected_percent in zip(entries, expected):
            assert pytest.approx(entry.percent_prize, 1e-7) == expected_percent

    @pytest.mark.django_db
    @pytest.mark.parametrize(
        "scores, user_props, exclusion_details, human_status, bot_status, expected",
        [
            (
                [100, 90, 80, 70, 60],
                [
                    {"is_bot": False},
                    {"is_bot": False},
                    {"is_bot": True, "is_primary_bot": True},
                    {"is_bot": True, "is_primary_bot": False},
                    {"is_bot": False},
                ],
                [
                    {
                        "user_index": 1,
                        "exclusion_status": ExclusionStatuses.EXCLUDE_AND_SHOW,
                    },
                    {
                        "user_index": 1,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "scope": "project",
                    },
                ],
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE_AND_SHOW,
                [
                    {
                        "user_index": 0,
                        "exclusion_status": ExclusionStatuses.INCLUDE,
                        "rank": 1,
                    },
                    {
                        "user_index": 1,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "rank": 2,
                    },
                    {
                        "user_index": 2,
                        "exclusion_status": ExclusionStatuses.EXCLUDE_AND_SHOW,
                        "rank": 2,
                    },
                    {
                        "user_index": 3,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "rank": 2,
                    },
                    {
                        "user_index": 4,
                        "exclusion_status": ExclusionStatuses.INCLUDE,
                        "rank": 2,
                    },
                ],
            ),
            (
                [50, 40, 30, 20],
                [
                    {"is_bot": False},
                    {"is_bot": True, "is_primary_bot": True},
                    {"is_bot": True, "is_primary_bot": False},
                    {"is_bot": False},
                ],
                [
                    {
                        "user_index": 0,
                        "exclusion_status": ExclusionStatuses.EXCLUDE_AND_SHOW,
                        "scope": "leaderboard",
                    },
                ],
                ExclusionStatuses.EXCLUDE,
                ExclusionStatuses.INCLUDE,
                [
                    {
                        "user_index": 0,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "rank": 1,
                    },
                    {
                        "user_index": 1,
                        "exclusion_status": ExclusionStatuses.INCLUDE,
                        "rank": 1,
                    },
                    {
                        "user_index": 2,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "rank": 2,
                    },
                    {
                        "user_index": 3,
                        "exclusion_status": ExclusionStatuses.EXCLUDE,
                        "rank": 2,
                    },
                ],
            ),
        ],
    )
    def test_assign_ranks__exclusions(
        self, scores, user_props, exclusion_details, human_status, bot_status, expected
    ):
        project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
        leaderboard = Leaderboard.objects.create(
            project=project,
            score_type=LeaderboardScoreTypes.PEER_TOURNAMENT,
            human_exclusion_status=human_status,
            bot_exclusion_status=bot_status,
        )
        users = [factory_user(**props) for props in user_props]

        for detail in exclusion_details:
            scope = detail.get("scope")
            MedalExclusionRecord.objects.create(
                user=users[detail["user_index"]],
                exclusion_type=MedalExclusionRecord.ExclusionTypes.OTHER,
                exclusion_status=detail.get(
                    "exclusion_status", ExclusionStatuses.EXCLUDE
                ),
                project=leaderboard.project if scope == "project" else None,
                leaderboard=leaderboard if scope == "leaderboard" else None,
            )

        entries = [
            LeaderboardEntry(user=users[index], score=score)
            for index, score in enumerate(scores)
        ]
        assign_exclusions_(entries, leaderboard)
        assign_ranks_(entries, leaderboard)

        entries_by_user_id = {entry.user_id: entry for entry in entries}
        for expectation in expected:
            user = users[expectation["user_index"]]
            entry = entries_by_user_id[user.id]
            assert entry.exclusion_status == expectation["exclusion_status"]
            assert entry.rank == expectation["rank"]

    @pytest.mark.django_db
    def test_commercial_bot_keeps_rank_but_not_prize(self):
        project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
        leaderboard = Leaderboard.objects.create(
            project=project,
            score_type=LeaderboardScoreTypes.PEER_TOURNAMENT,
            bot_exclusion_status=ExclusionStatuses.INCLUDE,
        )
        commercial_bot, hobbyist_bot, staff_bot = [
            factory_user(is_bot=True, is_primary_bot=True) for _ in range(3)
        ]
        for bot in (commercial_bot, staff_bot):
            MedalExclusionRecord.objects.create(
                user=bot,
                exclusion_type=MedalExclusionRecord.ExclusionTypes.COMMERCIAL_BOT,
                exclusion_status=ExclusionStatuses.EXCLUDE_PRIZE_ONLY,
            )
        MedalExclusionRecord.objects.create(
            user=staff_bot,
            exclusion_type=MedalExclusionRecord.ExclusionTypes.STAFF,
            exclusion_status=ExclusionStatuses.EXCLUDE_AND_SHOW_IN_ADVANCED,
        )

        entries = [
            LeaderboardEntry(user=commercial_bot, score=100, take=6),
            LeaderboardEntry(user=hobbyist_bot, score=90, take=3),
            LeaderboardEntry(user=staff_bot, score=80, take=1),
        ]
        assign_exclusions_(entries, leaderboard)
        assign_ranks_(entries, leaderboard)
        assign_prize_percentages_(entries, 0)
        assign_prizes_(entries, Decimal(1000))

        commercial, hobbyist, staff = entries
        assert commercial.exclusion_status == ExclusionStatuses.EXCLUDE_PRIZE_ONLY
        assert commercial.exclusion_type == "commercial_bot"
        assert commercial.rank == 1
        assert not commercial.prize
        assert hobbyist.exclusion_type is None
        assert hobbyist.rank == 2
        assert hobbyist.prize == 1000
        assert staff.exclusion_status == ExclusionStatuses.EXCLUDE_AND_SHOW_IN_ADVANCED
        assert staff.exclusion_type == "staff"
        serialized = LeaderboardEntrySerializer(entries, many=True).data
        assert [row["exclusion_type"] for row in serialized] == [
            "commercial_bot",
            None,
            None,
        ]

    @pytest.mark.parametrize(
        "user_props, human_status, bot_status, expected",
        [
            (
                {"is_bot": True, "is_primary_bot": True},
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE_AND_SHOW,
                ExclusionStatuses.EXCLUDE_AND_SHOW,
            ),
            (
                {"is_bot": True, "is_primary_bot": False},
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE,
            ),
            (
                {"is_bot": False},
                ExclusionStatuses.EXCLUDE,
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE,
            ),
            # Someone who left keeps their rank
            (
                {"is_bot": False},
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE,
                ExclusionStatuses.INCLUDE,
            ),
            (
                {"is_bot": False, "is_spam": True},
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.INCLUDE,
                ExclusionStatuses.EXCLUDE,
            ),
        ],
        ids=[
            "bot, bots excluded",
            "non-primary bot",
            "human, humans excluded",
            "human",
            "spam",
        ],
    )
    def test_assign_exclusions__deactivated_user(
        self, user_props, human_status, bot_status, expected
    ):
        leaderboard = Leaderboard.objects.create(
            project=factory_project(type=Project.ProjectTypes.TOURNAMENT),
            score_type=LeaderboardScoreTypes.PEER_TOURNAMENT,
            human_exclusion_status=human_status,
            bot_exclusion_status=bot_status,
        )
        entry = LeaderboardEntry(
            user=factory_user(is_active=False, **user_props), score=1
        )

        assign_exclusions_([entry], leaderboard)

        assert entry.exclusion_status == expected


class TestAssignConfidenceIntervals:
    @staticmethod
    def _make_scores(
        question_scores: dict[int, list[tuple[int, float]]],
    ) -> list[Score]:
        scores = []
        for question_id, user_scores in question_scores.items():
            question = Question(id=question_id, question_weight=1.0)
            for user_id, score in user_scores:
                scores.append(
                    Score(user_id=user_id, question=question, score=score, coverage=1)
                )
        return scores

    def test_intervals_bracket_point_estimates_and_respect_exclusions(self):
        # user 1 dominates every question, user 2 is a bot excluded from ranking
        # with a large score, users 3 and 4 are close to each other
        question_scores = {
            q: [
                (1, 50.0 + (q % 3)),
                (2, 40.0),
                (3, 10.0 + (q % 5)),
                (4, 10.0 + ((q + 1) % 5)),
            ]
            for q in range(1, 21)
        }
        scores = self._make_scores(question_scores)
        leaderboard = Leaderboard(score_type=LeaderboardScoreTypes.PEER_TOURNAMENT)
        entries = generate_entries_from_scores(scores, [], leaderboard)
        for entry in entries:
            entry.exclusion_status = (
                ExclusionStatuses.EXCLUDE_AND_SHOW
                if entry.user_id == 2
                else ExclusionStatuses.INCLUDE
            )
        assign_ranks_(entries, leaderboard)

        assign_confidence_intervals_(entries, scores, leaderboard, seed=0)

        by_user = {entry.user_id: entry for entry in entries}
        for entry in entries:
            assert entry.ci_lower <= entry.score <= entry.ci_upper
            assert entry.rank_ci_lower <= entry.rank <= entry.rank_ci_upper
        # a constant per-question score has no sampling variance
        assert by_user[2].ci_lower == by_user[2].ci_upper == by_user[2].score
        assert by_user[3].ci_lower < by_user[3].score < by_user[3].ci_upper

        # a clear winner is never displaced, an excluded entry does not take a rank
        assert by_user[1].rank_ci_lower == by_user[1].rank_ci_upper == 1
        assert by_user[2].rank_ci_lower == by_user[2].rank_ci_upper == 2
        # near-ties produce overlapping rank intervals
        assert by_user[3].rank_ci_lower == 2
        assert by_user[3].rank_ci_upper == 3
        assert by_user[4].rank_ci_lower == 2
        assert by_user[4].rank_ci_upper == 3

    def test_intervals_are_deterministic_for_a_leaderboard(self):
        scores = self._make_scores(
            {q: [(1, 10.0 + q), (2, 5.0 - q), (3, float(q % 4))] for q in range(1, 9)}
        )
        leaderboard = Leaderboard(
            id=7, score_type=LeaderboardScoreTypes.PEER_TOURNAMENT
        )
        runs = []
        for _ in range(2):
            entries = generate_entries_from_scores(scores, [], leaderboard)
            assign_ranks_(entries, leaderboard)
            assign_confidence_intervals_(
                entries, scores, leaderboard, bootstrap_count=200
            )
            runs.append(
                sorted(
                    (
                        e.user_id,
                        e.ci_lower,
                        e.ci_upper,
                        e.rank_ci_lower,
                        e.rank_ci_upper,
                    )
                    for e in entries
                )
            )
        assert runs[0] == runs[1]

    def test_unsupported_score_type_is_skipped(self):
        scores = self._make_scores({1: [(1, 10.0)]})
        leaderboard = Leaderboard(score_type=LeaderboardScoreTypes.MANUAL)
        entries = [LeaderboardEntry(user_id=1, score=10.0, rank=1)]

        assign_confidence_intervals_(entries, scores, leaderboard)

        assert entries[0].ci_lower is None
        assert entries[0].rank_ci_lower is None


@pytest.mark.django_db
def test_update_project_leaderboard_saves_confidence_intervals():
    project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
    leaderboard = Leaderboard.objects.create(
        project=project,
        score_type=LeaderboardScoreTypes.PEER_TOURNAMENT,
        finalize_time=timezone.now() + timedelta(days=30),
    )
    users = [factory_user() for _ in range(3)]
    for question_index in range(10):
        question = create_question(
            title=f"Question {question_index}",
            type=Question.QuestionType.BINARY,
            open_time=timezone.now() - timedelta(days=10),
            scheduled_close_time=timezone.now() - timedelta(days=2),
            actual_close_time=timezone.now() - timedelta(days=2),
            resolution="yes",
            resolution_set_time=timezone.now() - timedelta(days=1),
        )
        factory_post(question=question, default_project=project)
        for user_index, user in enumerate(users):
            factory_score(
                question=question,
                user=user,
                score_type=ScoreTypes.PEER,
                score=10 * (user_index + 1) + question_index % 3,
                coverage=1,
            )

    entries = update_project_leaderboard(project, leaderboard)

    assert len(entries) == 3
    saved_entries = list(leaderboard.entries.order_by("rank"))
    for entry in saved_entries:
        assert entry.ci_lower is not None and entry.ci_upper is not None
        assert entry.ci_lower <= entry.score <= entry.ci_upper
        assert entry.rank_ci_lower <= entry.rank <= entry.rank_ci_upper
    assert saved_entries[0].rank_ci_lower == saved_entries[0].rank_ci_upper == 1


def _binary_question(**kwargs) -> Question:
    return create_question(
        title="Question",
        type=Question.QuestionType.BINARY,
        open_time=timezone.now() - timedelta(days=10),
        cp_reveal_time=timezone.now() - timedelta(days=10),
        scheduled_close_time=timezone.now() + timedelta(days=10),
        scheduled_resolve_time=timezone.now() + timedelta(days=20),
        **kwargs,
    )


@pytest.mark.django_db
def test_generate_question_writing_leaderboard_entries():
    now = timezone.now()
    leaderboard = Leaderboard.objects.create(
        project=factory_project(type=Project.ProjectTypes.TOURNAMENT),
        score_type=LeaderboardScoreTypes.QUESTION_WRITING,
        start_time=now - timedelta(days=5),
        end_time=now + timedelta(days=5),
    )
    author, coauthor, idle_author = factory_user(), factory_user(), factory_user()
    forecasters = [factory_user() for _ in range(4)]

    group = factory_group_of_questions()
    group_post = factory_post(author=author, group_of_questions=group)
    group_post.coauthors.add(coauthor)
    group_q1 = _binary_question(group=group, post=group_post)
    group_q2 = _binary_question(group=group, post=group_post)
    single_q = _binary_question()
    factory_post(author=author, question=single_q)
    idle_q = _binary_question()
    factory_post(author=idle_author, question=idle_q)

    for forecaster, question in [
        (forecasters[0], group_q1),
        (forecasters[0], group_q1),
        (forecasters[1], group_q1),
        (forecasters[1], group_q2),
        (forecasters[2], group_q2),
        (forecasters[0], single_q),
    ]:
        factory_forecast(
            author=forecaster, question=question, start_time=now - timedelta(days=1)
        )
    factory_forecast(
        author=forecasters[3], question=group_q1, start_time=now - timedelta(days=10)
    )

    entries = generate_question_writing_leaderboard_entries(
        Question.objects.filter(
            pk__in=[group_q1.pk, group_q2.pk, single_q.pk, idle_q.pk]
        ),
        leaderboard,
    )

    by_user = {e.user_id: (e.score, e.contribution_count) for e in entries}
    assert by_user == {
        author.id: (pytest.approx(0.3), 2),
        coauthor.id: (pytest.approx(0.3), 1),
        idle_author.id: (0, 1),
    }
    assert [e.score for e in entries] == sorted(
        (e.score for e in entries), reverse=True
    )


@pytest.mark.django_db
def test_comment_insight_contributions_skip_deleted_and_private_comments():
    now = timezone.now()
    project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
    leaderboard = Leaderboard.objects.create(
        project=project,
        score_type=LeaderboardScoreTypes.COMMENT_INSIGHT,
        start_time=now - timedelta(days=5),
        end_time=now + timedelta(days=5),
    )
    post = factory_post(default_project=project)
    author, voter = factory_user(), factory_user()

    def voted_comment(**kwargs):
        comment = factory_comment(
            author=author,
            on_post=post,
            created_at=now - timedelta(days=2),
            **kwargs,
        )
        CommentVote.objects.create(
            user=voter,
            comment=comment,
            direction=1,
            created_at=now - timedelta(days=1),
        )

        return comment

    visible = voted_comment(text="visible")
    voted_comment(text="deleted later", is_soft_deleted=True)
    voted_comment(text="made private later", is_private=True)

    contributions = get_contribution_comment_insight(author, leaderboard)

    assert [c.comment.id for c in contributions] == [visible.id]


@pytest.mark.django_db
def test_comment_insight_contributions_require_positive_net_votes():
    project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
    leaderboard = Leaderboard(
        project=project, score_type=LeaderboardScoreTypes.COMMENT_INSIGHT
    )
    post = factory_post(default_project=project)
    author, voter = factory_user(), factory_user()
    downvoted = factory_comment(author=author, on_post=post)
    mixed_votes = factory_comment(author=author, on_post=post)
    for comment in (downvoted, mixed_votes):
        CommentVote.objects.create(
            user=voter, comment=comment, direction=CommentVote.VoteDirection.DOWN
        )

    assert get_contribution_comment_insight(author, leaderboard) == []

    CommentVote.objects.create(
        user=factory_user(), comment=mixed_votes, direction=CommentVote.VoteDirection.UP
    )
    assert get_contribution_comment_insight(author, leaderboard) == []

    CommentVote.objects.create(
        user=factory_user(), comment=mixed_votes, direction=CommentVote.VoteDirection.UP
    )
    contributions = get_contribution_comment_insight(author, leaderboard)
    assert [(c.comment, c.score) for c in contributions] == [(mixed_votes, 1)]


@pytest.mark.django_db
def test_generate_comment_insight_leaderboard_entries():
    now = timezone.now()
    project = factory_project(type=Project.ProjectTypes.TOURNAMENT)
    leaderboard = Leaderboard.objects.create(
        project=project,
        score_type=LeaderboardScoreTypes.COMMENT_INSIGHT,
        start_time=now - timedelta(days=5),
        end_time=now + timedelta(days=5),
    )
    post = factory_post(default_project=project)
    author, other_author = factory_user(), factory_user()
    voters = [factory_user() for _ in range(2)]

    def comment_with_votes(comment_author, directions, voted_at):
        comment = factory_comment(
            author=comment_author, on_post=post, created_at=now - timedelta(days=2)
        )
        for voter, direction in zip(voters, directions):
            CommentVote.objects.create(
                user=voter, comment=comment, direction=direction, created_at=voted_at
            )

    in_period = now - timedelta(days=1)
    comment_with_votes(author, [1, 1], in_period)
    comment_with_votes(author, [1], in_period)
    comment_with_votes(author, [1, -1], in_period)
    comment_with_votes(author, [1], now - timedelta(days=10))
    comment_with_votes(other_author, [1], in_period)

    entries = generate_comment_insight_leaderboard_entries(leaderboard)

    assert [(e.user_id, e.contribution_count) for e in entries] == [
        (author.id, 2),
        (other_author.id, 1),
    ]
    assert [e.score for e in entries] == pytest.approx([1.67, 1.0])
