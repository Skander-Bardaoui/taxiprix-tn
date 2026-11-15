from datetime import datetime

from app.models.location import Coordinates
from app.models.route import RouteGeometry, RouteResult
from app.services.route_estimate import build_route_estimate
from tests.helpers import TUNIS_AIRPORT, TUNIS_ORIGIN, make_tariffs


def make_route() -> RouteResult:
    return RouteResult(
        distance_m=9000.0,
        duration_s=1200.0,
        geometry=RouteGeometry(
            coordinates=[
                (10.1815, 36.8065),
                (10.2272, 36.8510),
            ]
        ),
    )


def test_route_estimate_applies_traffic_before_fare() -> None:
    estimate = build_route_estimate(
        route=make_route(),
        departure_time=datetime(2026, 11, 16, 7, 30),
        tariffs=make_tariffs(),
    )

    assert estimate.distance_km == 9.0
    assert estimate.duration_min == 28.0
    assert estimate.breakdown.total == 6254
    assert estimate.price_min == 6254
    assert estimate.price_max == 7505
    assert len(estimate.warnings) == 2
    assert estimate.route_geometry.coordinates[0] == (10.1815, 36.8065)


def test_route_estimate_keeps_geometry_off_peak() -> None:
    estimate = build_route_estimate(
        route=make_route(),
        departure_time=datetime(2026, 11, 16, 12, 0),
        tariffs=make_tariffs(),
    )

    assert estimate.duration_min == 20.0
    assert "Aucun multiplicateur" in estimate.warnings[-1]


def test_route_estimate_passes_surcharge_detection_context() -> None:
    tariffs = make_tariffs(
        surcharges={
            "night": {
                "enabled": True,
                "verified": False,
                "value": {
                    "percentage": 10,
                    "start": "22:00",
                    "end": "05:00",
                },
            },
            "airport": {
                "enabled": True,
                "verified": False,
                "value": {
                    "amount_millimes": 500,
                    "zones": [
                        {
                            "name": "Tunis-Carthage",
                            "lat": TUNIS_AIRPORT["lat"],
                            "lon": TUNIS_AIRPORT["lon"],
                            "radius_m": 3000,
                        }
                    ],
                },
            },
            "luggage": {
                "enabled": True,
                "verified": False,
                "value": {"amount_per_bag_millimes": 250},
            },
        }
    )

    estimate = build_route_estimate(
        route=make_route(),
        departure_time=datetime(2026, 11, 16, 23, 0),
        tariffs=tariffs,
        origin=Coordinates(**TUNIS_ORIGIN),
        destination=Coordinates(**TUNIS_AIRPORT),
        luggage_count=1,
    )

    assert [surcharge.label for surcharge in estimate.breakdown.surcharges] == [
        "Supplément de nuit (22:00-05:00)",
        "Supplément aéroport (Tunis-Carthage)",
        "Supplément bagages (1 bagage)",
    ]
    assert sum(
        warning.startswith("Supplément non vérifié")
        for warning in estimate.warnings
    ) == 3
