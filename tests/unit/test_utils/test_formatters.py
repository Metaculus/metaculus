import json
from pathlib import Path

import pytest

from utils.formatters import abbreviated_number, compact_percent_text, percent_text

# The frontend's abbreviatedNumber is tested against the same cases.
CASES_PATH = (
    Path(__file__).resolve().parents[3]
    / "front_end/src/utils/formatters/__tests__/abbreviated_number_cases.json"
)
CASES = json.loads(CASES_PATH.read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda c: str(c["value"]))
def test_abbreviated_number_matches_frontend(case):
    assert (
        abbreviated_number(
            case["value"],
            sigfigs=case.get("sigfigs", 3),
            min_thousands_pow=case.get("minThousandsPow", 4),
        )
        == case["expected"]
    )


@pytest.mark.parametrize(
    "probability, expected",
    [(0.12, "12"), (0.12345, "12.3"), (0.001, "0.1"), (0.999, "99.9"), (1, "100")],
)
def test_percent_text(probability, expected):
    assert percent_text(probability) == expected


@pytest.mark.parametrize(
    "probability, expected",
    [
        (0.376, "38"),
        (0.05, "5"),
        (0.95, "95"),
        (0.032, "3.2"),
        (0.03, "3"),
        (0.004, "0.4"),
        (0.001, "0.1"),
        (0.996, "99.6"),
        (0.999, "99.9"),
        (0.0004, "0.04"),
        (0.9996, "99.96"),
        (0, "0"),
        (1, "100"),
    ],
)
def test_compact_percent_text(probability, expected):
    assert compact_percent_text(probability) == expected
