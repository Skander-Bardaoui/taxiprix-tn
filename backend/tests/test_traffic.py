from datetime import datetime

import pytest

from app.services.traffic import TUNIS_TIMEZONE, apply_traffic_multiplier
from tests.helpers import make_tariffs


@pytest.mark.parametrize(
    ("hour", "minute", "expected_duration", "multiplier"),
    [
        (6, 59, 1200.0, 1.0),
        (7, 0, 1680.0, 1.4),
        (8, 59, 1680.0, 1.4),
        (9, 0, 1200.0, 1.0),
        (16, 29, 1200.0, 1.0),
        (16, 30, 1680.0, 1.4),
        (18, 59, 1680.0, 1.4),
        (19, 0, 1200.0, 1.0),
    ],
)
def test_peak_hours(
    hour: int,
    minute: int,
    expected_duration: float,
    multiplier: float,
) -> None:
    departure = datetime(2026, 11, 16, hour, minute)

    adjustment = apply_traffic_multiplier(
        duration_s=1200.0,
        departure_time=departure,
        tariffs=make_tariffs(),
    )

    assert adjustment.duration_s == expected_duration
    assert adjustment.multiplier == multiplier


def test_naive_departure_is_interpreted_as_tunis_local_time() -> None:
    adjustment = apply_traffic_multiplier(
        duration_s=600.0,
        departure_time=datetime(2026, 11, 16, 7, 30),
        tariffs=make_tariffs(),
    )

    assert adjustment.local_departure.tzinfo == TUNIS_TIMEZONE
    assert adjustment.local_departure.hour == 7


def test_aware_departure_is_converted_to_tunis_time() -> None:
    departure = datetime.fromisoformat("2026-11-16T06:30:00+00:00")

    adjustment = apply_traffic_multiplier(
        duration_s=600.0,
        departure_time=departure,
        tariffs=make_tariffs(),
    )

    assert adjustment.local_departure.hour == 7
    assert adjustment.multiplier == 1.4


def test_peak_warning_mentions_multiplier_and_period() -> None:
    adjustment = apply_traffic_multiplier(
        duration_s=1200.0,
        departure_time=datetime(2026, 11, 16, 17, 0),
        tariffs=make_tariffs(),
    )

    assert "temps réel" in adjustment.warnings[0]
    assert "40 %" in adjustment.warnings[0]
    assert "16:30-19:00" in adjustment.warnings[0]


def test_off_peak_warning_states_no_multiplier() -> None:
    adjustment = apply_traffic_multiplier(
        duration_s=1200.0,
        departure_time=datetime(2026, 11, 16, 12, 0),
        tariffs=make_tariffs(),
    )

    assert adjustment.multiplier == 1.0
    assert "Aucun multiplicateur" in adjustment.warnings[0]
    assert "temps réel" in adjustment.warnings[0]
