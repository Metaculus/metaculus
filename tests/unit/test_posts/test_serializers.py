from datetime import timedelta

import pytest

from posts.serializers import SubscriptionSpecificTimeSerializer


class TestSubscriptionSpecificTimeSerializer:
    @staticmethod
    def get_serializer(recurrence_interval):
        return SubscriptionSpecificTimeSerializer(
            data={
                "type": "specific_time",
                "next_trigger_datetime": "2024-10-13T00:00:00Z",
                "recurrence_interval": recurrence_interval,
            }
        )

    @pytest.mark.parametrize(
        "value, expected",
        [
            (None, None),
            # The options offered in the UI
            ("", None),
            ("7 00:00:00", timedelta(days=7)),
            ("30 00:00:00", timedelta(days=30)),
            ("365 00:00:00", timedelta(days=365)),
            # Limits
            ("00:00:00", None),
            ("01:00:00", timedelta(hours=1)),
            ("3660 00:00:00", timedelta(days=3660)),
        ],
    )
    def test_recurrence_interval(self, value, expected):
        serializer = self.get_serializer(value)

        assert serializer.is_valid(), serializer.errors
        assert serializer.validated_data["recurrence_interval"] == expected

    @pytest.mark.parametrize(
        "value",
        [
            "-1 00:00:00",
            "00:30:00",
            "00:59:59",
            "3660 00:00:01",
            "4000 00:00:00",
        ],
    )
    def test_recurrence_interval__out_of_limits(self, value):
        serializer = self.get_serializer(value)

        assert not serializer.is_valid()
        assert set(serializer.errors) == {"recurrence_interval"}
