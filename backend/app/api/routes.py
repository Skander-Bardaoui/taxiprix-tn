from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import (
    get_app_settings,
    get_geocoding_service,
    get_routing_service,
    get_tariffs,
)
from app.core.config import Settings
from app.models.estimate import EstimateRequest, EstimateResponse
from app.models.geocoding import GeocodeResult
from app.models.health import HealthResponse
from app.models.tariffs import Tariffs
from app.services.geocoding import GeocodingService
from app.services.route_estimate import build_route_estimate
from app.services.routing import RoutingService

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["Système"],
    summary="Vérifier l'état de l'API",
)
def health(
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> HealthResponse:
    return HealthResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
    )


@router.get(
    "/tariffs",
    response_model=Tariffs,
    tags=["Tarifs"],
    summary="Consulter les tarifs en vigueur",
)
def read_tariffs(
    tariffs: Annotated[Tariffs, Depends(get_tariffs)],
) -> Tariffs:
    return tariffs


@router.get(
    "/geocode/search",
    response_model=list[GeocodeResult],
    tags=["Géocodage"],
    summary="Rechercher un lieu en Tunisie",
)
async def search_geocode(
    q: Annotated[
        str,
        Query(
            min_length=2,
            max_length=200,
            description="Adresse ou nom de lieu à rechercher en Tunisie.",
        ),
    ],
    geocoding_service: Annotated[
        GeocodingService,
        Depends(get_geocoding_service),
    ],
) -> list[GeocodeResult]:
    return await geocoding_service.search(q)


@router.post(
    "/estimate",
    response_model=EstimateResponse,
    tags=["Estimation"],
    summary="Estimer le prix d'une course",
)
async def create_estimate(
    payload: EstimateRequest,
    tariffs: Annotated[Tariffs, Depends(get_tariffs)],
    routing_service: Annotated[RoutingService, Depends(get_routing_service)],
) -> EstimateResponse:
    route = await routing_service.get_route(
        origin=payload.origin,
        destination=payload.destination,
    )
    return build_route_estimate(
        route=route,
        departure_time=payload.departure_time,
        tariffs=tariffs,
        origin=payload.origin,
        destination=payload.destination,
        force_night_surcharge=payload.force_night_surcharge,
        force_airport_surcharge=payload.force_airport_surcharge,
        luggage_count=payload.luggage_count,
    )
