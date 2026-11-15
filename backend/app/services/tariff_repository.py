import json
from pathlib import Path

from pydantic import ValidationError

from app.models.tariffs import Tariffs


class TariffConfigurationError(RuntimeError):
    """Raised when the tariff configuration cannot be loaded or validated."""


def load_tariffs(path: Path) -> Tariffs:
    try:
        with path.open(encoding="utf-8") as file:
            raw_data = json.load(file)
    except (OSError, json.JSONDecodeError) as exc:
        raise TariffConfigurationError(
            f"Unable to read tariff configuration from {path}: {exc}"
        ) from exc

    try:
        return Tariffs.model_validate(raw_data)
    except ValidationError as exc:
        raise TariffConfigurationError(
            f"Invalid tariff configuration in {path}: {exc}"
        ) from exc
