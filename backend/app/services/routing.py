import logging
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, SecretStr

from app.core.errors import (
    RouteNotFoundError,
    RoutingAuthenticationError,
    RoutingNotConfiguredError,
    UpstreamInvalidResponseError,
    UpstreamQuotaExceededError,
    UpstreamTimeoutError,
    UpstreamUnavailableError,
)
from app.core.http import HTTP_TIMEOUT_SECONDS
from app.models.location import Coordinates
from app.models.route import RouteGeometry, RouteResult

logger = logging.getLogger(__name__)

ORS_DIRECTIONS_URL = (
    "https://api.openrouteservice.org/v2/directions/driving-car/geojson"
)


class _ORSSummary(BaseModel):
    model_config = ConfigDict(extra="ignore")

    distance: float = Field(gt=0)
    duration: float = Field(gt=0)


class _ORSProperties(BaseModel):
    model_config = ConfigDict(extra="ignore")

    summary: _ORSSummary


class _ORSGeometry(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: str
    coordinates: list[tuple[float, float]]


class _ORSFeature(BaseModel):
    model_config = ConfigDict(extra="ignore")

    properties: _ORSProperties
    geometry: _ORSGeometry


class _ORSResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    features: list[_ORSFeature]


class RoutingService:
    def __init__(
        self,
        client: httpx.AsyncClient,
        api_key: SecretStr | None,
    ) -> None:
        self._client = client
        self._api_key = api_key

    @property
    def is_configured(self) -> bool:
        return self._api_key is not None

    async def get_route(
        self,
        origin: Coordinates,
        destination: Coordinates,
    ) -> RouteResult:
        if self._api_key is None:
            raise RoutingNotConfiguredError(
                "Le service d'itinéraire n'est pas configuré. "
                "Renseignez la variable ORS_API_KEY."
            )

        response = await self._request(origin, destination)
        return self._parse_response(response)

    async def _request(
        self,
        origin: Coordinates,
        destination: Coordinates,
    ) -> httpx.Response:
        api_key = self._api_key
        if api_key is None:
            raise RoutingNotConfiguredError(
                "Le service d'itinéraire n'est pas configuré. "
                "Renseignez la variable ORS_API_KEY."
            )

        try:
            response = await self._client.post(
                ORS_DIRECTIONS_URL,
                headers={
                    "Authorization": api_key.get_secret_value(),
                    "Accept": "application/geo+json, application/json",
                },
                json={
                    "coordinates": [
                        [origin.lon, origin.lat],
                        [destination.lon, destination.lat],
                    ],
                    "instructions": False,
                },
                timeout=HTTP_TIMEOUT_SECONDS,
            )
        except httpx.TimeoutException as exc:
            logger.warning("OpenRouteService request timed out")
            raise UpstreamTimeoutError(
                "Le service d'itinéraire n'a pas répondu dans les 10 secondes. "
                "Veuillez réessayer."
            ) from exc
        except httpx.RequestError as exc:
            logger.warning(
                "OpenRouteService request failed: %s",
                type(exc).__name__,
            )
            raise UpstreamUnavailableError(
                "Le service d'itinéraire est temporairement indisponible."
            ) from exc

        if response.status_code == 404:
            logger.info("OpenRouteService found no route")
            raise RouteNotFoundError(
                "Aucun itinéraire n'a été trouvé entre le départ et la destination."
            )
        if response.status_code == 429:
            logger.warning("OpenRouteService quota exceeded")
            raise UpstreamQuotaExceededError(
                "Le quota du service d'itinéraire est dépassé. "
                "Veuillez réessayer plus tard."
            )
        if response.status_code == 403:
            logger.warning("OpenRouteService access denied or quota exceeded")
            raise UpstreamQuotaExceededError(
                "L'accès au service d'itinéraire est refusé ou son quota est "
                "dépassé. Vérifiez la clé ORS_API_KEY et le quota du compte."
            )
        if response.status_code == 401:
            logger.warning("OpenRouteService authentication error: 401")
            raise RoutingAuthenticationError(
                "La clé API du service d'itinéraire est invalide ou non autorisée."
            )
        if response.status_code >= 500:
            logger.warning(
                "OpenRouteService server error: %s",
                response.status_code,
            )
            raise UpstreamUnavailableError(
                "Le service d'itinéraire est temporairement indisponible."
            )
        if response.status_code >= 400:
            logger.warning(
                "OpenRouteService rejected the request: %s",
                response.status_code,
            )
            raise UpstreamUnavailableError(
                "Le service d'itinéraire a refusé la requête."
            )

        return response

    def _parse_response(self, response: httpx.Response) -> RouteResult:
        try:
            payload: Any = response.json()
            parsed = _ORSResponse.model_validate(payload)
        except (ValueError, ValidationError) as exc:
            logger.warning("OpenRouteService returned an invalid payload")
            raise UpstreamInvalidResponseError(
                "Le service d'itinéraire a renvoyé une réponse invalide."
            ) from exc

        if not parsed.features:
            raise RouteNotFoundError(
                "Aucun itinéraire n'a été trouvé entre le départ et la destination."
            )

        feature = parsed.features[0]
        if feature.geometry.type != "LineString":
            raise UpstreamInvalidResponseError(
                "Le service d'itinéraire a renvoyé une géométrie invalide."
            )

        return RouteResult(
            distance_m=feature.properties.summary.distance,
            duration_s=feature.properties.summary.duration,
            geometry=RouteGeometry(coordinates=feature.geometry.coordinates),
        )
