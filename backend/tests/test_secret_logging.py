import asyncio
import logging

import httpx
import pytest
import respx
from pydantic import SecretStr

from app.core.errors import RoutingAuthenticationError
from app.models.location import Coordinates
from app.services.routing import ORS_DIRECTIONS_URL, RoutingService
from tests.helpers import TEST_ORS_KEY, TUNIS_AIRPORT, TUNIS_ORIGIN


@respx.mock
def test_ors_api_key_is_never_logged(caplog: pytest.LogCaptureFixture) -> None:
    respx.post(ORS_DIRECTIONS_URL).mock(return_value=httpx.Response(401))

    async def scenario() -> None:
        async with httpx.AsyncClient() as client:
            service = RoutingService(
                client=client,
                api_key=SecretStr(TEST_ORS_KEY),
            )
            await service.get_route(
                origin=Coordinates(**TUNIS_ORIGIN),
                destination=Coordinates(**TUNIS_AIRPORT),
            )

    with caplog.at_level(logging.WARNING, logger="app.services.routing"):
        with pytest.raises(RoutingAuthenticationError):
            asyncio.run(scenario())

    assert "authentication error" in caplog.text
    assert TEST_ORS_KEY not in caplog.text
