from datetime import date

from pydantic import SecretStr

from app.core.config import Settings
from app.models.tariffs import Tariffs

TEST_ORS_KEY = "test-ors-key-not-real"
TEST_USER_AGENT = "TaxiPrixTNTests/0.1 (tests@example.com)"

TUNIS_ORIGIN: dict[str, float] = {"lat": 36.8065, "lon": 10.1815}
TUNIS_AIRPORT: dict[str, float] = {"lat": 36.8510, "lon": 10.2272}

ORS_ROUTE_RESPONSE: dict[str, object] = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "properties": {
                "summary": {
                    "distance": 9000.0,
                    "duration": 1200.0,
                }
            },
            "geometry": {
                "type": "LineString",
                "coordinates": [
                    [10.1815, 36.8065],
                    [10.2050, 36.8300],
                    [10.2272, 36.8510],
                ],
            },
        }
    ],
}

NOMINATIM_RESULTS: list[dict[str, str]] = [
    {
        "lat": "36.8065",
        "lon": "10.1815",
        "display_name": "Tunis, Tunisie",
    },
    {
        "lat": "36.8510",
        "lon": "10.2272",
        "display_name": "Aéroport de Tunis-Carthage, Tunisie",
    },
]


def make_settings(ors_api_key: str | None = TEST_ORS_KEY) -> Settings:
    secret_key = SecretStr(ors_api_key) if ors_api_key is not None else None
    return Settings(
        environment="development",
        ors_api_key=secret_key,
        nominatim_user_agent=TEST_USER_AGENT,
        cache_ttl_seconds=60,
    )


def make_tariffs(**overrides: object) -> Tariffs:
    data: dict[str, object] = {
        "currency": "TND",
        "last_update": date(2022, 12, 15),
        "base_fare_millimes": 900,
        "step_millimes": 47,
        "step_meters": 79.0,
        "waiting_millimes_per_step": None,
        "waiting_step_seconds": None,
        "range_factor_min": 1.0,
        "range_factor_max": 1.2,
        "traffic_multipliers": [
            {"start": "07:00", "end": "09:00", "multiplier": 1.4},
            {"start": "16:30", "end": "19:00", "multiplier": 1.4},
        ],
    }
    data.update(overrides)
    return Tariffs.model_validate(data)
