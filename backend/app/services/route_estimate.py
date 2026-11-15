from datetime import datetime

from app.models.estimate import EstimateResponse
from app.models.location import Coordinates
from app.models.route import RouteResult
from app.models.tariffs import Tariffs
from app.services.fare import estimate_fare
from app.services.traffic import apply_traffic_multiplier


def build_route_estimate(
    route: RouteResult,
    departure_time: datetime | None,
    tariffs: Tariffs,
    *,
    origin: Coordinates | None = None,
    destination: Coordinates | None = None,
    force_night_surcharge: bool | None = None,
    force_airport_surcharge: bool | None = None,
    luggage_count: int = 0,
) -> EstimateResponse:
    traffic = apply_traffic_multiplier(
        duration_s=route.duration_s,
        departure_time=departure_time,
        tariffs=tariffs,
    )
    fare = estimate_fare(
        distance_m=route.distance_m,
        duration_s=traffic.duration_s,
        tariffs=tariffs,
        local_time=traffic.local_departure.time(),
        origin=origin,
        destination=destination,
        force_night_surcharge=force_night_surcharge,
        force_airport_surcharge=force_airport_surcharge,
        luggage_count=luggage_count,
    )

    return EstimateResponse(
        price_min=fare.price_min,
        price_max=fare.price_max,
        breakdown=fare.breakdown,
        distance_km=fare.distance_km,
        duration_min=fare.duration_min,
        warnings=[*fare.warnings, *traffic.warnings],
        route_geometry=route.geometry,
    )
