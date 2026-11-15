import json

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.services.geocoding import NOMINATIM_SEARCH_URL
from app.services.routing import ORS_DIRECTIONS_URL
from tests.helpers import (
    NOMINATIM_RESULTS,
    ORS_ROUTE_RESPONSE,
    TEST_ORS_KEY,
    TEST_USER_AGENT,
    TUNIS_AIRPORT,
    TUNIS_ORIGIN,
)

ESTIMATE_PAYLOAD = {
    "origin": TUNIS_ORIGIN,
    "destination": TUNIS_AIRPORT,
    "departure_time": "2026-11-16T07:30:00",
}


def test_health(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "app_name": "TaxiPrix TN API",
        "version": "0.1.0",
        "environment": "development",
    }


def test_tariffs(client: TestClient) -> None:
    response = client.get("/tariffs")

    assert response.status_code == 200
    body = response.json()
    assert body["currency"] == "TND"
    assert body["last_update"] == "2022-12-15"
    assert body["base_fare_millimes"] == 900
    assert body["step_millimes"] == 47
    assert body["step_meters"] == 79.0
    assert body["waiting_millimes_per_step"] is None
    assert body["waiting_step_seconds"] is None
    assert body["range_factor_min"] == 1.0
    assert body["range_factor_max"] == 1.2
    assert body["traffic_multipliers"] == [
        {"start": "07:00:00", "end": "09:00:00", "multiplier": 1.4},
        {"start": "16:30:00", "end": "19:00:00", "multiplier": 1.4},
    ]
    assert body["surcharges"]["night"] == {
        "enabled": False,
        "verified": False,
        "value": {"percentage": None, "start": None, "end": None},
    }
    assert body["surcharges"]["airport"]["value"]["amount_millimes"] is None
    assert len(body["surcharges"]["airport"]["value"]["zones"]) == 5
    assert body["surcharges"]["luggage"] == {
        "enabled": False,
        "verified": False,
        "value": {"amount_per_bag_millimes": None},
    }


@respx.mock
def test_estimate_never_applies_unconfigured_surcharges(
    client: TestClient,
) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=ORS_ROUTE_RESPONSE)
    )
    payload = {
        **ESTIMATE_PAYLOAD,
        "force_night_surcharge": True,
        "force_airport_surcharge": True,
        "luggage_count": 2,
    }

    response = client.post("/estimate", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["breakdown"]["surcharges"] == []
    assert all(
        not warning.startswith("Supplément non vérifié")
        for warning in body["warnings"]
    )
    assert sum(
        warning.startswith("Supplément") and "non configuré" in warning
        for warning in body["warnings"]
    ) == 3


@respx.mock
def test_estimate_with_peak_traffic(client: TestClient) -> None:
    ors_route = respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=ORS_ROUTE_RESPONSE)
    )

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 200
    assert response.json() == {
        "price_min": 6254,
        "price_max": 7505,
        "breakdown": {
            "base_fare": 900,
            "distance_part": 5354,
            "waiting_part": 0,
            "surcharges": [],
            "total": 6254,
        },
        "distance_km": 9.0,
        "duration_min": 28.0,
        "warnings": [
            "Tarif d'attente non configuré : les frais d'attente ne sont pas inclus.",
            (
                "Le trafic en temps réel n'est pas disponible via OpenRouteService. "
                "La durée estimée a été majorée de 40 % (07:00-09:00)."
            ),
        ],
        "route_geometry": {
            "type": "LineString",
            "coordinates": [
                [10.1815, 36.8065],
                [10.2050, 36.83],
                [10.2272, 36.851],
            ],
        },
    }
    assert ors_route.call_count == 1
    request = ors_route.calls[0].request
    assert request.headers["Authorization"] == TEST_ORS_KEY
    assert request.headers["Accept"].startswith("application/geo+json")
    assert json.loads(request.content) == {
        "coordinates": [
            [TUNIS_ORIGIN["lon"], TUNIS_ORIGIN["lat"]],
            [TUNIS_AIRPORT["lon"], TUNIS_AIRPORT["lat"]],
        ],
        "instructions": False,
    }


@respx.mock
def test_estimate_off_peak_does_not_apply_multiplier(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=ORS_ROUTE_RESPONSE)
    )
    payload = {**ESTIMATE_PAYLOAD, "departure_time": "2026-11-16T12:00:00"}

    response = client.post("/estimate", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["duration_min"] == 20.0
    assert body["warnings"][-1] == (
        "Le trafic en temps réel n'est pas disponible via OpenRouteService. "
        "Aucun multiplicateur horaire n'a été appliqué à la durée estimée."
    )


@respx.mock
def test_estimate_converts_utc_departure_to_tunis_time(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=ORS_ROUTE_RESPONSE)
    )
    payload = {**ESTIMATE_PAYLOAD, "departure_time": "2026-11-16T06:30:00Z"}

    response = client.post("/estimate", json=payload)

    assert response.status_code == 200
    assert response.json()["duration_min"] == 28.0


def test_estimate_without_ors_key_returns_503(
    client_without_ors_key: TestClient,
) -> None:
    response = client_without_ors_key.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 503
    assert response.json() == {
        "detail": (
            "Le service d'itinéraire n'est pas configuré. "
            "Renseignez la variable ORS_API_KEY."
        ),
        "code": "routing_not_configured",
    }


@respx.mock
def test_estimate_timeout_returns_504(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        side_effect=httpx.TimeoutException("timeout")
    )

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 504
    assert response.json()["code"] == "upstream_timeout"
    assert "10 secondes" in response.json()["detail"]


@respx.mock
def test_estimate_quota_returns_503(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(return_value=httpx.Response(429))

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 503
    assert response.json()["code"] == "upstream_quota_exceeded"
    assert "quota" in response.json()["detail"]


@respx.mock
def test_estimate_quota_403_returns_503(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(return_value=httpx.Response(403))

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 503
    assert response.json()["code"] == "upstream_quota_exceeded"
    assert "quota" in response.json()["detail"]


@respx.mock
def test_estimate_returns_422_for_empty_features(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json={"features": []})
    )

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 422
    assert response.json()["code"] == "route_not_found"


@respx.mock
def test_estimate_returns_422_when_no_route_exists(client: TestClient) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(return_value=httpx.Response(404))

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 422
    assert response.json() == {
        "detail": (
            "Aucun itinéraire n'a été trouvé entre le départ et la destination."
        ),
        "code": "route_not_found",
    }


@respx.mock
def test_estimate_returns_502_for_invalid_ors_payload(
    client: TestClient,
) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json={"features": [{"bad": "payload"}]})
    )

    response = client.post("/estimate", json=ESTIMATE_PAYLOAD)

    assert response.status_code == 502
    assert response.json()["code"] == "upstream_invalid_response"


def test_estimate_rejects_coordinates_outside_tunisia(
    client: TestClient,
) -> None:
    payload = {
        "origin": {"lat": 48.8566, "lon": 2.3522},
        "destination": TUNIS_AIRPORT,
    }

    response = client.post("/estimate", json=payload)

    assert response.status_code == 422
    assert "Tunisie" in response.text


def test_estimate_rejects_identical_locations(client: TestClient) -> None:
    payload = {
        "origin": TUNIS_ORIGIN,
        "destination": TUNIS_ORIGIN,
    }

    response = client.post("/estimate", json=payload)

    assert response.status_code == 422
    assert "différents" in response.text


@pytest.mark.parametrize(
    "payload",
    [
        {"origin": TUNIS_ORIGIN},
        {"origin": TUNIS_ORIGIN, "destination": TUNIS_AIRPORT, "extra": True},
        {"origin": {"lat": 36.8}, "destination": TUNIS_AIRPORT},
        {
            "origin": TUNIS_ORIGIN,
            "destination": TUNIS_AIRPORT,
            "departure_time": "not-a-date",
        },
        {
            "origin": TUNIS_ORIGIN,
            "destination": TUNIS_AIRPORT,
            "luggage_count": -1,
        },
    ],
)
def test_estimate_validation_errors(
    client: TestClient,
    payload: dict[str, object],
) -> None:
    response = client.post("/estimate", json=payload)

    assert response.status_code == 422


@respx.mock
def test_geocode_search(client: TestClient) -> None:
    nominatim_route = respx.get(NOMINATIM_SEARCH_URL).mock(
        return_value=httpx.Response(200, json=NOMINATIM_RESULTS)
    )

    response = client.get("/geocode/search", params={"q": "Tunis Centre"})

    assert response.status_code == 200
    assert response.json() == [
        {"label": "Tunis, Tunisie", "lat": 36.8065, "lon": 10.1815},
        {
            "label": "Aéroport de Tunis-Carthage, Tunisie",
            "lat": 36.851,
            "lon": 10.2272,
        },
    ]
    request = nominatim_route.calls[0].request
    assert request.headers["User-Agent"] == TEST_USER_AGENT
    assert request.url.params["q"] == "Tunis Centre"
    assert request.url.params["countrycodes"] == "tn"
    assert request.url.params["limit"] == "5"
    assert request.url.params["format"] == "jsonv2"


@respx.mock
def test_geocode_cache_avoids_duplicate_requests(client: TestClient) -> None:
    nominatim_route = respx.get(NOMINATIM_SEARCH_URL).mock(
        return_value=httpx.Response(200, json=NOMINATIM_RESULTS)
    )

    first_response = client.get("/geocode/search", params={"q": "Tunis"})
    second_response = client.get("/geocode/search", params={"q": "  tunis  "})

    assert first_response.status_code == 200
    assert second_response.status_code == 200
    assert nominatim_route.call_count == 1


@respx.mock
def test_geocode_quota_returns_503(client: TestClient) -> None:
    respx.get(NOMINATIM_SEARCH_URL).mock(return_value=httpx.Response(429))

    response = client.get("/geocode/search", params={"q": "Tunis"})

    assert response.status_code == 503
    assert response.json()["code"] == "upstream_quota_exceeded"
    assert "géocodage" in response.json()["detail"]


@respx.mock
def test_geocode_timeout_returns_504(client: TestClient) -> None:
    respx.get(NOMINATIM_SEARCH_URL).mock(
        side_effect=httpx.TimeoutException("timeout")
    )

    response = client.get("/geocode/search", params={"q": "Tunis"})

    assert response.status_code == 504
    assert response.json()["code"] == "upstream_timeout"


def test_geocode_rejects_short_query(client: TestClient) -> None:
    response = client.get("/geocode/search", params={"q": "T"})

    assert response.status_code == 422


def test_openapi_exposes_the_four_endpoints(client: TestClient) -> None:
    response = client.get("/openapi.json")

    assert response.status_code == 200
    assert set(response.json()["paths"]) == {
        "/health",
        "/tariffs",
        "/geocode/search",
        "/estimate",
    }


def test_cors_allows_configured_frontend_origin(client: TestClient) -> None:
    response = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_ors_key_is_not_exposed_in_settings_repr(test_settings: object) -> None:
    assert TEST_ORS_KEY not in repr(test_settings)
