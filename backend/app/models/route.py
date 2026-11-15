from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class RouteGeometry(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    type: Literal["LineString"] = "LineString"
    coordinates: list[tuple[float, float]] = Field(
        min_length=2,
        description="Suite de points [longitude, latitude].",
    )


class RouteResult(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    distance_m: float = Field(gt=0, description="Distance routière en mètres.")
    duration_s: float = Field(gt=0, description="Durée routière en secondes.")
    geometry: RouteGeometry = Field(description="Géométrie GeoJSON de l'itinéraire.")
