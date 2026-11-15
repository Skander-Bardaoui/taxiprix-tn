from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.helpers import make_settings


@pytest.fixture()
def test_settings() -> Settings:
    return make_settings()


@pytest.fixture()
def test_app(test_settings: Settings) -> FastAPI:
    return create_app(test_settings)


@pytest.fixture()
def client(test_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(test_app) as test_client:
        yield test_client


@pytest.fixture()
def client_without_ors_key() -> Iterator[TestClient]:
    application = create_app(make_settings(ors_api_key=None))
    with TestClient(application) as test_client:
        yield test_client
