import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.core.config import Settings, get_settings
from app.core.errors import ServiceError
from app.core.http import HTTP_TIMEOUT_SECONDS
from app.core.logging import configure_logging
from app.services.geocoding import GeocodingService
from app.services.routing import RoutingService
from app.services.tariff_repository import TariffConfigurationError, load_tariffs

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging(app_settings.log_level)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        tariffs = load_tariffs(app_settings.resolved_tariffs_path)
        http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(HTTP_TIMEOUT_SECONDS),
        )
        geocoding_service = GeocodingService(
            client=http_client,
            user_agent=app_settings.nominatim_user_agent,
            cache_ttl_seconds=app_settings.cache_ttl_seconds,
        )
        routing_service = RoutingService(
            client=http_client,
            api_key=app_settings.ors_api_key,
        )

        app_instance.state.settings = app_settings
        app_instance.state.tariffs = tariffs
        app_instance.state.geocoding_service = geocoding_service
        app_instance.state.routing_service = routing_service

        logger.info(
            "Starting %s v%s (environment=%s)",
            app_settings.app_name,
            app_settings.app_version,
            app_settings.environment,
        )
        logger.info(
            "Loaded tariffs updated on %s in %s",
            tariffs.last_update,
            tariffs.currency,
        )
        logger.info(
            "Geocoding cache TTL set to %s seconds",
            app_settings.cache_ttl_seconds,
        )
        if routing_service.is_configured:
            logger.info("OpenRouteService routing is configured")
        else:
            logger.warning(
                "ORS_API_KEY is not configured; POST /estimate will return 503"
            )

        try:
            yield
        finally:
            await http_client.aclose()
            logger.info("Stopping %s", app_settings.app_name)

    application = FastAPI(
        title=app_settings.app_name,
        version=app_settings.app_version,
        description=(
            "API d'estimation du prix d'une course en taxi individuel en Tunisie. "
            "Tous les montants sont exprimés en millimes (1 TND = 1 000 millimes)."
        ),
        debug=app_settings.debug,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(router)

    @application.exception_handler(TariffConfigurationError)
    async def handle_tariff_configuration_error(
        _request: Request,
        exc: TariffConfigurationError,
    ) -> JSONResponse:
        logger.error("Tariff configuration error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "Configuration tarifaire indisponible."},
        )

    @application.exception_handler(ServiceError)
    async def handle_service_error(
        _request: Request,
        exc: ServiceError,
    ) -> JSONResponse:
        logger.warning("Service error code=%s", exc.code)
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
        )

    return application


app = create_app()
