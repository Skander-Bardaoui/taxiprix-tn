import math
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

TUNISIA_MIN_LAT = 30.23
TUNISIA_MAX_LAT = 37.54
TUNISIA_MIN_LON = 7.49
TUNISIA_MAX_LON = 11.60


class Coordinates(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    lat: float = Field(description="Latitude du point.")
    lon: float = Field(description="Longitude du point.")

    @model_validator(mode="after")
    def validate_tunisia_bounds(self) -> Self:
        if not math.isfinite(self.lat) or not math.isfinite(self.lon):
            raise ValueError("Les coordonnées doivent être des nombres finis.")
        if not (
            TUNISIA_MIN_LAT <= self.lat <= TUNISIA_MAX_LAT
            and TUNISIA_MIN_LON <= self.lon <= TUNISIA_MAX_LON
        ):
            raise ValueError("Les coordonnées doivent se situer en Tunisie.")
        return self
