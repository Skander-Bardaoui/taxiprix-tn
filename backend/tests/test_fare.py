import pytest
from pydantic import ValidationError

from app.services.fare import estimate_fare
from tests.helpers import make_tariffs


def test_reference_estimate_for_ten_kilometers() -> None:
    result = estimate_fare(
        distance_m=10_000.0,
        duration_s=900.0,
        tariffs=make_tariffs(),
    )

    assert result.breakdown.base_fare == 900
    assert result.breakdown.distance_part == 5_949
    assert result.breakdown.waiting_part == 0
    assert result.breakdown.surcharges == []
    assert result.breakdown.total == 6_849
    assert result.price_min == 6_849
    assert result.price_max == 8_219
    assert result.distance_km == 10.0
    assert result.duration_min == 15.0
    assert len(result.warnings) == 1
    assert "attente" in result.warnings[0]


def test_waiting_is_ignored_and_reported_when_tariff_is_empty() -> None:
    result = estimate_fare(
        distance_m=1_000.0,
        duration_s=0.0,
        tariffs=make_tariffs(),
    )

    assert result.breakdown.waiting_part == 0
    assert result.warnings == [
        "Tarif d'attente non configuré : les frais d'attente ne sont pas inclus."
    ]


def test_distance_part_rounds_half_up_to_the_millime() -> None:
    tariffs = make_tariffs(
        base_fare_millimes=0,
        step_millimes=1,
        step_meters=2.0,
        range_factor_min=1.0,
        range_factor_max=1.0,
    )

    result = estimate_fare(distance_m=1.0, duration_s=0.0, tariffs=tariffs)

    assert result.breakdown.distance_part == 1
    assert result.price_min == 1
    assert result.price_max == 1


def test_estimate_accepts_a_very_long_distance() -> None:
    result = estimate_fare(
        distance_m=1_000_000.0,
        duration_s=86_400.0,
        tariffs=make_tariffs(),
    )

    assert result.distance_km == 1_000.0
    assert result.price_min > result.breakdown.base_fare
    assert result.price_max >= result.price_min


def test_estimate_rejects_zero_distance() -> None:
    with pytest.raises(ValueError, match="distance_m"):
        estimate_fare(distance_m=0.0, duration_s=10.0, tariffs=make_tariffs())


def test_estimate_rejects_negative_duration() -> None:
    with pytest.raises(ValueError, match="duration_s"):
        estimate_fare(distance_m=1.0, duration_s=-1.0, tariffs=make_tariffs())


def test_estimate_rejects_non_finite_distance() -> None:
    with pytest.raises(ValueError, match="distance_m"):
        estimate_fare(
            distance_m=float("nan"),
            duration_s=10.0,
            tariffs=make_tariffs(),
        )


def test_tariffs_require_both_waiting_fields() -> None:
    with pytest.raises(ValidationError):
        make_tariffs(waiting_millimes_per_step=10)


def test_tariffs_require_ordered_range_factors() -> None:
    with pytest.raises(ValidationError):
        make_tariffs(range_factor_min=1.3, range_factor_max=1.2)
