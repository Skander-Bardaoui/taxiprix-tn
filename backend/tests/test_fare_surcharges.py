from datetime import time

import pytest

from app.models.location import Coordinates
from app.models.tariffs import Tariffs
from app.services.fare import estimate_fare
from tests.helpers import TUNIS_AIRPORT, TUNIS_ORIGIN, make_tariffs

ORIGIN = Coordinates(**TUNIS_ORIGIN)
AIRPORT = Coordinates(**TUNIS_AIRPORT)
OUTSIDE = Coordinates(lat=36.8065, lon=10.1815)

TUNIS_ZONE = {
    "name": "Tunis-Carthage",
    "lat": TUNIS_AIRPORT["lat"],
    "lon": TUNIS_AIRPORT["lon"],
    "radius_m": 3000,
}


def surcharge_tariffs(
    *,
    night: dict[str, object] | None = None,
    airport: dict[str, object] | None = None,
    luggage: dict[str, object] | None = None,
) -> Tariffs:
    surcharges: dict[str, object] = {}
    if night is not None:
        surcharges["night"] = night
    if airport is not None:
        surcharges["airport"] = airport
    if luggage is not None:
        surcharges["luggage"] = luggage

    return make_tariffs(
        base_fare_millimes=1000,
        step_millimes=1,
        step_meters=1.0,
        range_factor_min=1.0,
        range_factor_max=1.0,
        surcharges=surcharges,
    )


def night_config(
    *,
    enabled: bool = True,
    verified: bool = False,
    percentage: float | None = 10,
    start: str | None = "22:00",
    end: str | None = "05:00",
) -> dict[str, object]:
    if percentage is None:
        start = None
        end = None

    return {
        "enabled": enabled,
        "verified": verified,
        "value": {"percentage": percentage, "start": start, "end": end},
    }


def airport_config(
    *,
    enabled: bool = True,
    verified: bool = False,
    amount_millimes: int | None = 500,
    zones: list[dict[str, object]] | None = None,
) -> dict[str, object]:
    return {
        "enabled": enabled,
        "verified": verified,
        "value": {
            "amount_millimes": amount_millimes,
            "zones": [TUNIS_ZONE] if zones is None else zones,
        },
    }


def luggage_config(
    *,
    enabled: bool = True,
    verified: bool = False,
    amount_per_bag_millimes: int | None = 250,
) -> dict[str, object]:
    return {
        "enabled": enabled,
        "verified": verified,
        "value": {"amount_per_bag_millimes": amount_per_bag_millimes},
    }


def unverified_warnings(warnings: list[str]) -> list[str]:
    return [
        warning
        for warning in warnings
        if warning.startswith("Supplément non vérifié")
    ]


@pytest.mark.parametrize(
    ("enabled", "verified", "percentage", "applied", "has_warning"),
    [
        (True, False, 10, True, True),
        (True, True, 10, True, False),
        (False, False, 10, False, False),
        (True, False, None, False, False),
    ],
)
def test_night_surcharge_states(
    enabled: bool,
    verified: bool,
    percentage: float | None,
    applied: bool,
    has_warning: bool,
) -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(
            night=night_config(
                enabled=enabled,
                verified=verified,
                percentage=percentage,
            )
        ),
        local_time=time(23, 0),
    )

    assert (len(result.breakdown.surcharges) == 1) is applied
    if applied:
        assert result.breakdown.surcharges[0].amount_millimes == 200
        assert result.breakdown.total == 2200
    else:
        assert result.breakdown.total == 2000
    assert (len(unverified_warnings(result.warnings)) == 1) is has_warning


@pytest.mark.parametrize(
    ("clock", "applied"),
    [
        (time(21, 59), False),
        (time(22, 0), True),
        (time(0, 0), True),
        (time(4, 59), True),
        (time(5, 0), False),
        (time(12, 0), False),
    ],
)
def test_night_surcharge_period_boundaries(clock: time, applied: bool) -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(night=night_config()),
        local_time=clock,
    )

    assert (len(result.breakdown.surcharges) == 1) is applied


def test_night_surcharge_supports_a_same_day_period() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(
            night=night_config(start="01:00", end="04:00")
        ),
        local_time=time(2, 0),
    )

    assert result.breakdown.surcharges[0].amount_millimes == 200


def test_night_surcharge_can_be_forced_outside_period() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(night=night_config()),
        local_time=time(12, 0),
        force_night_surcharge=True,
    )

    assert result.breakdown.surcharges[0].amount_millimes == 200
    assert result.breakdown.total == 2200


def test_night_surcharge_can_be_disabled_inside_period() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(night=night_config()),
        local_time=time(23, 0),
        force_night_surcharge=False,
    )

    assert result.breakdown.surcharges == []
    assert result.breakdown.total == 2000


def test_night_surcharge_without_local_time_is_not_detected() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(night=night_config()),
    )

    assert result.breakdown.surcharges == []


@pytest.mark.parametrize(
    ("enabled", "verified", "amount_millimes", "near_airport", "applied", "has_warning"),
    [
        (True, False, 500, True, True, True),
        (True, True, 500, True, True, False),
        (False, False, 500, True, False, False),
        (True, False, None, True, False, False),
        (True, False, 500, False, False, False),
    ],
)
def test_airport_surcharge_states(
    enabled: bool,
    verified: bool,
    amount_millimes: int | None,
    near_airport: bool,
    applied: bool,
    has_warning: bool,
) -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(
            airport=airport_config(
                enabled=enabled,
                verified=verified,
                amount_millimes=amount_millimes,
            )
        ),
        origin=AIRPORT if near_airport else OUTSIDE,
        destination=OUTSIDE,
    )

    assert (len(result.breakdown.surcharges) == 1) is applied
    if applied:
        assert result.breakdown.surcharges[0].label == (
            "Supplément aéroport (Tunis-Carthage)"
        )
        assert result.breakdown.surcharges[0].amount_millimes == 500
        assert result.breakdown.total == 2500
    else:
        assert result.breakdown.total == 2000
    assert (len(unverified_warnings(result.warnings)) == 1) is has_warning


def test_airport_surcharge_detects_the_destination() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(airport=airport_config()),
        origin=OUTSIDE,
        destination=AIRPORT,
    )

    assert result.breakdown.surcharges[0].label == (
        "Supplément aéroport (Tunis-Carthage)"
    )


def test_airport_surcharge_can_be_forced_outside_any_zone() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(airport=airport_config()),
        origin=OUTSIDE,
        destination=OUTSIDE,
        force_airport_surcharge=True,
    )

    assert result.breakdown.surcharges[0].label == "Supplément aéroport"
    assert result.breakdown.surcharges[0].amount_millimes == 500


def test_airport_surcharge_can_be_disabled_inside_zone() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(airport=airport_config()),
        origin=AIRPORT,
        destination=OUTSIDE,
        force_airport_surcharge=False,
    )

    assert result.breakdown.surcharges == []


def test_airport_surcharge_without_coordinates_is_not_detected() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(airport=airport_config()),
    )

    assert result.breakdown.surcharges == []


@pytest.mark.parametrize(
    ("enabled", "verified", "amount_per_bag", "count", "applied", "has_warning"),
    [
        (True, False, 250, 2, True, True),
        (True, True, 250, 2, True, False),
        (False, False, 250, 2, False, False),
        (True, False, None, 2, False, False),
        (True, False, 250, 0, False, False),
    ],
)
def test_luggage_surcharge_states(
    enabled: bool,
    verified: bool,
    amount_per_bag: int | None,
    count: int,
    applied: bool,
    has_warning: bool,
) -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(
            luggage=luggage_config(
                enabled=enabled,
                verified=verified,
                amount_per_bag_millimes=amount_per_bag,
            )
        ),
        luggage_count=count,
    )

    assert (len(result.breakdown.surcharges) == 1) is applied
    if applied:
        assert result.breakdown.surcharges[0].label == (
            "Supplément bagages (2 bagages)"
        )
        assert result.breakdown.surcharges[0].amount_millimes == 500
        assert result.breakdown.total == 2500
    else:
        assert result.breakdown.total == 2000
    assert (len(unverified_warnings(result.warnings)) == 1) is has_warning


def test_luggage_surcharge_uses_singular_label() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(luggage=luggage_config()),
        luggage_count=1,
    )

    assert result.breakdown.surcharges[0].label == "Supplément bagages (1 bagage)"


def test_all_surcharges_are_listed_in_the_breakdown() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(
            night=night_config(),
            airport=airport_config(),
            luggage=luggage_config(),
        ),
        local_time=time(23, 0),
        origin=AIRPORT,
        destination=OUTSIDE,
        luggage_count=1,
    )

    assert [surcharge.label for surcharge in result.breakdown.surcharges] == [
        "Supplément de nuit (22:00-05:00)",
        "Supplément aéroport (Tunis-Carthage)",
        "Supplément bagages (1 bagage)",
    ]
    assert [surcharge.amount_millimes for surcharge in result.breakdown.surcharges] == [
        200,
        500,
        250,
    ]
    assert result.breakdown.total == 2950
    assert len(unverified_warnings(result.warnings)) == 3


def test_forced_surcharges_without_values_are_ignored_with_warnings() -> None:
    result = estimate_fare(
        distance_m=1000.0,
        duration_s=600.0,
        tariffs=surcharge_tariffs(),
        local_time=time(23, 0),
        origin=AIRPORT,
        destination=OUTSIDE,
        force_night_surcharge=True,
        force_airport_surcharge=True,
        luggage_count=2,
    )

    assert result.breakdown.surcharges == []
    assert result.breakdown.total == 2000
    assert unverified_warnings(result.warnings) == []
    assert result.warnings[1:] == [
        "Supplément de nuit non configuré : aucun montant n'a été appliqué.",
        "Supplément aéroport non configuré : aucun montant n'a été appliqué.",
        "Supplément bagages non configuré : aucun montant n'a été appliqué.",
    ]


def test_negative_luggage_count_is_rejected() -> None:
    with pytest.raises(ValueError, match="luggage_count"):
        estimate_fare(
            distance_m=1000.0,
            duration_s=600.0,
            tariffs=surcharge_tariffs(),
            luggage_count=-1,
        )
