from pydantic import BaseModel, ConfigDict, Field


class GeocodeResult(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    label: str = Field(min_length=1, description="Adresse lisible du lieu.")
    lat: float = Field(
        ge=-90,
        le=90,
        allow_inf_nan=False,
        description="Latitude du lieu.",
    )
    lon: float = Field(
        ge=-180,
        le=180,
        allow_inf_nan=False,
        description="Longitude du lieu.",
    )
