import math
from datetime import time
from decimal import ROUND_HALF_UP, Decimal

from app.models.estimate import FareBreakdown, FareEstimate, Surcharge
from app.models.location import Coordinates
from app.models.tariffs import (
    AirportSurchargeConfig,
    AirportZone,
    LuggageSurchargeConfig,
    NightSurchargeConfig,
    Tariffs,
)

MILLIME_QUANTUM = Decimal("1")
EARTH_RADIUS_M = 6_371_000.0
UNVERIFIED_SURCHARGE_PREFIX = "Supplément non vérifié"


def _to_decimal(value: float) -> Decimal:
    return Decimal(str(value))


def _round_millimes(value: Decimal) -> int:
    return int(value.quantize(MILLIME_QUANTUM, rounding=ROUND_HALF_UP))


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")


def _is_in_period(value: time, start: time, end: time) -> bool:
    if start <= end:
        return start <= value < end
    return value >= start or value < end


def _distance_m(
    origin_lat: float,
    origin_lon: float,
    target_lat: float,
    target_lon: float,
) -> float:
    origin_lat_rad = math.radians(origin_lat)
    target_lat_rad = math.radians(target_lat)
    delta_lat = target_lat_rad - origin_lat_rad
    delta_lon = math.radians(target_lon - origin_lon)

    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(origin_lat_rad)
        * math.cos(target_lat_rad)
        * math.sin(delta_lon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(haversine))


def _find_airport_zone(
    origin: Coordinates | None,
    destination: Coordinates | None,
    zones: list[AirportZone],
) -> AirportZone | None:
    for zone in zones:
        for point in (origin, destination):
            if point is None:
                continue
            distance = _distance_m(point.lat, point.lon, zone.lat, zone.lon)
            if distance <= zone.radius_m:
                return zone
    return None


def _unverified_warning(label: str) -> str:
    return f"{UNVERIFIED_SURCHARGE_PREFIX} : {label}."


def _night_surcharge(
    config: NightSurchargeConfig,
    *,
    local_time: time | None,
    force: bool | None,
    subtotal: int,
) -> tuple[Surcharge | None, str | None]:
    value = config.value
    detected = (
        local_time is not None
        and value.start is not None
        and value.end is not None
        and _is_in_period(local_time, value.start, value.end)
    )
    applies = force if force is not None else detected

    if not applies:
        return None, None

    if (
        not config.enabled
        or value.percentage is None
        or value.start is None
        or value.end is None
    ):
        if force is True:
            return None, (
                "Supplément de nuit non configuré : "
                "aucun montant n'a été appliqué."
            )
        return None, None

    amount = _round_millimes(
        Decimal(subtotal) * _to_decimal(value.percentage) / Decimal(100)
    )
    label = (
        f"Supplément de nuit ({_format_time(value.start)}-"
        f"{_format_time(value.end)})"
    )
    surcharge = Surcharge(label=label, amount_millimes=amount)
    warning = None if config.verified else _unverified_warning(label)
    return surcharge, warning


def _airport_surcharge(
    config: AirportSurchargeConfig,
    *,
    origin: Coordinates | None,
    destination: Coordinates | None,
    force: bool | None,
) -> tuple[Surcharge | None, str | None]:
    zone = _find_airport_zone(origin, destination, config.value.zones)
    detected = zone is not None
    applies = force if force is not None else detected

    if not applies:
        return None, None

    if not config.enabled or config.value.amount_millimes is None:
        if force is True:
            return None, (
                "Supplément aéroport non configuré : "
                "aucun montant n'a été appliqué."
            )
        return None, None

    label = "Supplément aéroport"
    if zone is not None:
        label = f"{label} ({zone.name})"
    surcharge = Surcharge(
        label=label,
        amount_millimes=config.value.amount_millimes,
    )
    warning = None if config.verified else _unverified_warning(label)
    return surcharge, warning


def _luggage_surcharge(
    config: LuggageSurchargeConfig,
    *,
    luggage_count: int,
) -> tuple[Surcharge | None, str | None]:
    if luggage_count <= 0:
        return None, None

    if not config.enabled or config.value.amount_per_bag_millimes is None:
        return None, (
            "Supplément bagages non configuré : "
            "aucun montant n'a été appliqué."
        )

    noun = "bagage" if luggage_count == 1 else "bagages"
    label = f"Supplément bagages ({luggage_count} {noun})"
    surcharge = Surcharge(
        label=label,
        amount_millimes=luggage_count * config.value.amount_per_bag_millimes,
    )
    warning = None if config.verified else _unverified_warning(label)
    return surcharge, warning


def estimate_fare(
    distance_m: float,
    duration_s: float,
    tariffs: Tariffs,
    *,
    local_time: time | None = None,
    origin: Coordinates | None = None,
    destination: Coordinates | None = None,
    force_night_surcharge: bool | None = None,
    force_airport_surcharge: bool | None = None,
    luggage_count: int = 0,
) -> FareEstimate:
    if not math.isfinite(distance_m) or distance_m <= 0:
        raise ValueError("distance_m must be a finite positive number")
    if not math.isfinite(duration_s) or duration_s < 0:
        raise ValueError("duration_s must be a finite non-negative number")
    if luggage_count < 0:
        raise ValueError("luggage_count must be non-negative")

    distance_part = _round_millimes(
        (_to_decimal(distance_m) / _to_decimal(tariffs.step_meters))
        * Decimal(tariffs.step_millimes)
    )

    waiting_part = 0
    warnings: list[str] = []
    if (
        tariffs.waiting_millimes_per_step is None
        or tariffs.waiting_step_seconds is None
    ):
        warnings.append(
            "Tarif d'attente non configuré : les frais d'attente ne sont pas inclus."
        )

    subtotal = tariffs.base_fare_millimes + distance_part + waiting_part
    surcharges: list[Surcharge] = []

    night, night_warning = _night_surcharge(
        tariffs.surcharges.night,
        local_time=local_time,
        force=force_night_surcharge,
        subtotal=subtotal,
    )
    if night is not None:
        surcharges.append(night)
    if night_warning is not None:
        warnings.append(night_warning)

    airport, airport_warning = _airport_surcharge(
        tariffs.surcharges.airport,
        origin=origin,
        destination=destination,
        force=force_airport_surcharge,
    )
    if airport is not None:
        surcharges.append(airport)
    if airport_warning is not None:
        warnings.append(airport_warning)

    luggage, luggage_warning = _luggage_surcharge(
        tariffs.surcharges.luggage,
        luggage_count=luggage_count,
    )
    if luggage is not None:
        surcharges.append(luggage)
    if luggage_warning is not None:
        warnings.append(luggage_warning)

    surcharge_total = sum(surcharge.amount_millimes for surcharge in surcharges)
    total = subtotal + surcharge_total

    price_min = _round_millimes(
        Decimal(total) * _to_decimal(tariffs.range_factor_min)
    )
    price_max = _round_millimes(
        Decimal(total) * _to_decimal(tariffs.range_factor_max)
    )

    return FareEstimate(
        price_min=price_min,
        price_max=price_max,
        breakdown=FareBreakdown(
            base_fare=tariffs.base_fare_millimes,
            distance_part=distance_part,
            waiting_part=waiting_part,
            surcharges=surcharges,
            total=total,
        ),
        distance_km=round(distance_m / 1000.0, 3),
        duration_min=round(duration_s / 60.0, 2),
        warnings=warnings,
    )
