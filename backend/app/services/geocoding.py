import logging
from typing import Any

import httpx
from cachetools import TTLCache
from pydantic import BaseModel, ConfigDict, TypeAdapter, ValidationError

from app.core.errors import (
    UpstreamInvalidResponseError,
    UpstreamQuotaExceededError,
    UpstreamTimeoutError,
    UpstreamUnavailableError,
)
from app.core.http import HTTP_TIMEOUT_SECONDS
from app.models.geocoding import GeocodeResult
from app.services.rate_limiter import AsyncRateLimiter

logger = logging.getLogger(__name__)

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_RESULT_LIMIT = 5
CACHE_MAX_SIZE = 256


class _NominatimPlace(BaseModel):
    model_config = ConfigDict(extra="ignore")

    lat: float
    lon: float
    display_name: str


_NOMINATIM_RESPONSE_ADAPTER = TypeAdapter(list[_NominatimPlace])


class GeocodingService:
    def __init__(
        self,
        client: httpx.AsyncClient,
        user_agent: str,
        cache_ttl_seconds: int,
        min_interval_seconds: float = 1.0,
    ) -> None:
        self._client = client
        self._user_agent = user_agent
        self._cache: TTLCache[str, tuple[GeocodeResult, ...]] = TTLCache(
            maxsize=CACHE_MAX_SIZE,
            ttl=cache_ttl_seconds,
        )
        self._rate_limiter = AsyncRateLimiter(min_interval_seconds)

    async def search(self, query: str) -> list[GeocodeResult]:
        normalized_query = query.strip()
        cache_key = normalized_query.casefold()

        cached_results = self._cache.get(cache_key)
        if cached_results is not None:
            return list(cached_results)

        await self._rate_limiter.acquire()
        response = await self._request(normalized_query)
        results = self._parse_response(response)
        self._cache[cache_key] = tuple(results)
        return results

    async def _request(self, query: str) -> httpx.Response:
        try:
            response = await self._client.get(
                NOMINATIM_SEARCH_URL,
                params={
                    "q": query,
                    "format": "jsonv2",
                    "countrycodes": "tn",
                    "limit": NOMINATIM_RESULT_LIMIT,
                    "addressdetails": 0,
                },
                headers={
                    "User-Agent": self._user_agent,
                    "Accept-Language": "fr",
                },
                timeout=HTTP_TIMEOUT_SECONDS,
            )
        except httpx.TimeoutException as exc:
            logger.warning("Nominatim request timed out")
            raise UpstreamTimeoutError(
                "Le service de géocodage n'a pas répondu dans les 10 secondes. "
                "Veuillez réessayer."
            ) from exc
        except httpx.RequestError as exc:
            logger.warning("Nominatim request failed: %s", type(exc).__name__)
            raise UpstreamUnavailableError(
                "Le service de géocodage est temporairement indisponible."
            ) from exc

        if response.status_code in {403, 429}:
            logger.warning("Nominatim quota or access error: %s", response.status_code)
            raise UpstreamQuotaExceededError(
                "Le quota du service de géocodage est dépassé. "
                "Veuillez réessayer plus tard."
            )
        if response.status_code >= 500:
            logger.warning("Nominatim server error: %s", response.status_code)
            raise UpstreamUnavailableError(
                "Le service de géocodage est temporairement indisponible."
            )
        if response.status_code >= 400:
            logger.warning("Nominatim rejected the request: %s", response.status_code)
            raise UpstreamUnavailableError(
                "Le service de géocodage a refusé la requête."
            )

        return response

    def _parse_response(self, response: httpx.Response) -> list[GeocodeResult]:
        try:
            payload: Any = response.json()
            places = _NOMINATIM_RESPONSE_ADAPTER.validate_python(payload)
        except (ValueError, ValidationError) as exc:
            logger.warning("Nominatim returned an invalid payload")
            raise UpstreamInvalidResponseError(
                "Le service de géocodage a renvoyé une réponse invalide."
            ) from exc

        return [
            GeocodeResult(
                label=place.display_name,
                lat=place.lat,
                lon=place.lon,
            )
            for place in places
        ]
