from datetime import datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.location import Coordinates
from app.models.route import RouteGeometry


class EstimateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    origin: Coordinates = Field(description="Point de départ de la course.")
    destination: Coordinates = Field(description="Destination de la course.")
    departure_time: datetime | None = Field(
        default=None,
        description=(
            "Départ prévu au format ISO 8601. Sans fuseau, l'heure locale "
            "de Tunisie (UTC+1) est utilisée."
        ),
    )
    force_night_surcharge: bool | None = Field(
        default=None,
        description=(
            "Force (true) ou désactive (false) le supplément de nuit. "
            "Null laisse la détection horaire automatique."
        ),
    )
    force_airport_surcharge: bool | None = Field(
        default=None,
        description=(
            "Force (true) ou désactive (false) le supplément aéroport. "
            "Null laisse la détection par zone automatique."
        ),
    )
    luggage_count: int = Field(
        default=0,
        ge=0,
        description="Nombre de bagages déclarés pour le supplément bagages.",
    )

    @model_validator(mode="after")
    def validate_distinct_locations(self) -> Self:
        if self.origin == self.destination:
            raise ValueError(
                "Le point de départ et la destination doivent être différents."
            )
        return self


class Surcharge(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    label: str = Field(min_length=1, description="Libellé de la surcharge.")
    amount_millimes: int = Field(ge=0, description="Montant en millimes.")


class FareBreakdown(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    base_fare: int = Field(ge=0, description="Tarif de base en millimes.")
    distance_part: int = Field(
        ge=0,
        description="Part liée à la distance en millimes.",
    )
    waiting_part: int = Field(
        ge=0,
        description="Part liée à l'attente en millimes.",
    )
    surcharges: list[Surcharge] = Field(
        default_factory=list,
        description="Surcharges appliquées, en millimes.",
    )
    total: int = Field(ge=0, description="Total avant fourchette, en millimes.")


class FareEstimate(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    price_min: int = Field(
        ge=0,
        description="Bas de la fourchette estimée, en millimes.",
    )
    price_max: int = Field(
        ge=0,
        description="Haut de la fourchette estimée, en millimes.",
    )
    breakdown: FareBreakdown = Field(description="Détail du calcul tarifaire.")
    distance_km: float = Field(ge=0, description="Distance convertie en kilomètres.")
    duration_min: float = Field(ge=0, description="Durée convertie en minutes.")
    warnings: list[str] = Field(
        default_factory=list,
        description="Avertissements à afficher à l'utilisateur.",
    )

    @model_validator(mode="after")
    def validate_range(self) -> Self:
        if self.price_min > self.price_max:
            raise ValueError("price_min must be lower than or equal to price_max")
        return self


class EstimateResponse(FareEstimate):
    route_geometry: RouteGeometry = Field(
        description="Géométrie GeoJSON de l'itinéraire routier.",
    )
