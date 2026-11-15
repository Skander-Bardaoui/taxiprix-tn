from typing import cast

from fastapi import Request

from app.core.config import Settings
from app.models.tariffs import Tariffs
from app.services.geocoding import GeocodingService
from app.services.routing import RoutingService


def get_app_settings(request: Request) -> Settings:
    return cast(Settings, request.app.state.settings)


def get_tariffs(request: Request) -> Tariffs:
    return cast(Tariffs, request.app.state.tariffs)


def get_geocoding_service(request: Request) -> GeocodingService:
    return cast(GeocodingService, request.app.state.geocoding_service)


def get_routing_service(request: Request) -> RoutingService:
    return cast(RoutingService, request.app.state.routing_service)
