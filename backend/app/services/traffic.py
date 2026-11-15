from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone

from app.models.tariffs import Tariffs

TUNIS_TIMEZONE = timezone(timedelta(hours=1), name="Africa/Tunis")
TRAFFIC_LIMITATION = (
    "Le trafic en temps réel n'est pas disponible via OpenRouteService."
)


@dataclass(frozen=True, slots=True)
class TrafficAdjustment:
    duration_s: float
    multiplier: float
    local_departure: datetime
    warnings: tuple[str, ...]


def resolve_tunis_departure(departure_time: datetime | None) -> datetime:
    if departure_time is None:
        return datetime.now(TUNIS_TIMEZONE)
    if departure_time.tzinfo is None:
        return departure_time.replace(tzinfo=TUNIS_TIMEZONE)
    return departure_time.astimezone(TUNIS_TIMEZONE)


def apply_traffic_multiplier(
    duration_s: float,
    departure_time: datetime | None,
    tariffs: Tariffs,
) -> TrafficAdjustment:
    local_departure = resolve_tunis_departure(departure_time)
    local_time = local_departure.time()

    for period in tariffs.traffic_multipliers:
        if _is_in_period(local_time, period.start, period.end):
            adjusted_duration = round(duration_s * period.multiplier, 3)
            increase_percent = round((period.multiplier - 1.0) * 100)
            warning = (
                f"{TRAFFIC_LIMITATION} La durée estimée a été majorée de "
                f"{increase_percent} % "
                f"({_format_time(period.start)}-{_format_time(period.end)})."
            )
            return TrafficAdjustment(
                duration_s=adjusted_duration,
                multiplier=period.multiplier,
                local_departure=local_departure,
                warnings=(warning,),
            )

    warning = (
        f"{TRAFFIC_LIMITATION} Aucun multiplicateur horaire n'a été appliqué "
        "à la durée estimée."
    )
    return TrafficAdjustment(
        duration_s=duration_s,
        multiplier=1.0,
        local_departure=local_departure,
        warnings=(warning,),
    )


def _is_in_period(value: time, start: time, end: time) -> bool:
    return start <= value < end


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")
