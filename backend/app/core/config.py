from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "TaxiPrix TN API"
    app_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = False
    log_level: LogLevel = "INFO"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    tariffs_path: Path = BACKEND_DIR / "config" / "tariffs.json"
    ors_api_key: SecretStr | None = None
    nominatim_user_agent: str = Field(default="TaxiPrixTN/0.1", min_length=3)
    cache_ttl_seconds: int = Field(default=3600, gt=0)

    @field_validator("log_level", mode="before")
    @classmethod
    def normalize_log_level(cls, value: object) -> object:
        if isinstance(value, str):
            return value.upper()
        return value

    @field_validator("ors_api_key", mode="before")
    @classmethod
    def normalize_optional_api_key(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, SecretStr):
            raw_value = value.get_secret_value()
        elif isinstance(value, str):
            raw_value = value
        else:
            return value

        stripped_value = raw_value.strip()
        return stripped_value or None

    @field_validator("nominatim_user_agent")
    @classmethod
    def validate_nominatim_user_agent(cls, value: str) -> str:
        stripped_value = value.strip()
        if not stripped_value:
            raise ValueError("nominatim_user_agent must not be empty")
        return stripped_value

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    @property
    def resolved_tariffs_path(self) -> Path:
        if self.tariffs_path.is_absolute():
            return self.tariffs_path
        return BACKEND_DIR / self.tariffs_path


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
