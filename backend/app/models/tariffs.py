import math
from datetime import date, time
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.location import Coordinates


class TrafficMultiplier(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    start: time = Field(description="Début de la plage horaire locale.")
    end: time = Field(description="Fin exclusive de la plage horaire locale.")
    multiplier: float = Field(
        ge=1.0,
        description="Multiplicateur appliqué à la durée d'itinéraire.",
    )

    @model_validator(mode="after")
    def validate_period(self) -> Self:
        if self.start.tzinfo is not None or self.end.tzinfo is not None:
            raise ValueError("traffic multiplier times must not include a timezone")
        if self.start >= self.end:
            raise ValueError("traffic multiplier start must be before end")
        return self


class NightSurchargeValue(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    percentage: float | None = Field(
        default=None,
        gt=0,
        description="Majoration en pourcentage du montant de la course.",
    )
    start: time | None = Field(
        default=None,
        description="Début de la plage de nuit, heure locale.",
    )
    end: time | None = Field(
        default=None,
        description="Fin exclusive de la plage de nuit, heure locale.",
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> Self:
        fields = (self.percentage, self.start, self.end)
        if any(value is not None for value in fields) and not all(
            value is not None for value in fields
        ):
            raise ValueError(
                "night surcharge percentage, start and end must all be set "
                "or all be null"
            )

        if self.start is not None and self.end is not None:
            if self.start.tzinfo is not None or self.end.tzinfo is not None:
                raise ValueError(
                    "night surcharge times must not include a timezone"
                )
            if self.start == self.end:
                raise ValueError(
                    "night surcharge start and end must be different"
                )

        return self


class NightSurchargeConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    enabled: bool = Field(
        default=False,
        description="Active l'application automatique ou forcée du supplément.",
    )
    verified: bool = Field(
        default=False,
        description="Indique si le montant a été vérifié officiellement.",
    )
    value: NightSurchargeValue = Field(
        default_factory=NightSurchargeValue,
        description="Paramètres du supplément de nuit.",
    )


class AirportZone(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1, description="Nom de l'aéroport ou de la zone.")
    lat: float = Field(description="Latitude du centre de la zone.")
    lon: float = Field(description="Longitude du centre de la zone.")
    radius_m: float = Field(
        gt=0,
        description="Rayon de détection autour du centre, en mètres.",
    )

    @model_validator(mode="after")
    def validate_zone(self) -> Self:
        if not math.isfinite(self.radius_m):
            raise ValueError("airport zone radius must be finite")
        Coordinates(lat=self.lat, lon=self.lon)
        return self


class AirportSurchargeValue(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    amount_millimes: int | None = Field(
        default=None,
        ge=0,
        description="Supplément fixe en millimes, null si non vérifié.",
    )
    zones: list[AirportZone] = Field(
        default_factory=list,
        description="Zones aéroportuaires utilisées pour la détection.",
    )

    @model_validator(mode="after")
    def validate_zone_names(self) -> Self:
        names = [zone.name.casefold() for zone in self.zones]
        if len(names) != len(set(names)):
            raise ValueError("airport zone names must be unique")
        return self


class AirportSurchargeConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    enabled: bool = Field(
        default=False,
        description="Active l'application automatique ou forcée du supplément.",
    )
    verified: bool = Field(
        default=False,
        description="Indique si le montant a été vérifié officiellement.",
    )
    value: AirportSurchargeValue = Field(
        default_factory=AirportSurchargeValue,
        description="Paramètres du supplément aéroport.",
    )


class LuggageSurchargeValue(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    amount_per_bag_millimes: int | None = Field(
        default=None,
        ge=0,
        description="Supplément fixe par bagage en millimes, null si non vérifié.",
    )


class LuggageSurchargeConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    enabled: bool = Field(
        default=False,
        description="Active l'application du supplément bagages.",
    )
    verified: bool = Field(
        default=False,
        description="Indique si le montant a été vérifié officiellement.",
    )
    value: LuggageSurchargeValue = Field(
        default_factory=LuggageSurchargeValue,
        description="Paramètres du supplément bagages.",
    )


class Surcharges(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    night: NightSurchargeConfig = Field(
        default_factory=NightSurchargeConfig,
        description="Supplément de nuit.",
    )
    airport: AirportSurchargeConfig = Field(
        default_factory=AirportSurchargeConfig,
        description="Supplément aéroport.",
    )
    luggage: LuggageSurchargeConfig = Field(
        default_factory=LuggageSurchargeConfig,
        description="Supplément bagages.",
    )


class Tariffs(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    currency: str = Field(
        min_length=3,
        max_length=3,
        pattern=r"^[A-Z]{3}$",
        description="Code ISO 4217 de la devise.",
    )
    last_update: date = Field(description="Date de dernière mise à jour officielle.")
    base_fare_millimes: int = Field(
        ge=0,
        description="Tarif de base en millimes.",
    )
    step_millimes: int = Field(
        gt=0,
        description="Prix d'un pas de distance en millimes.",
    )
    step_meters: float = Field(
        gt=0,
        description="Longueur d'un pas de distance en mètres.",
    )
    waiting_millimes_per_step: int | None = Field(
        default=None,
        ge=0,
        description="Prix d'un pas d'attente en millimes, null si non vérifié.",
    )
    waiting_step_seconds: int | None = Field(
        default=None,
        gt=0,
        description="Durée d'un pas d'attente en secondes, null si non vérifié.",
    )
    range_factor_min: float = Field(
        gt=0,
        description="Facteur multiplicatif bas de la fourchette.",
    )
    range_factor_max: float = Field(
        gt=0,
        description="Facteur multiplicatif haut de la fourchette.",
    )
    traffic_multipliers: list[TrafficMultiplier] = Field(
        default_factory=list,
        description="Multiplicateurs de durée par plage horaire locale.",
    )
    surcharges: Surcharges = Field(
        default_factory=Surcharges,
        description="Suppléments tarifaires configurables.",
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> Self:
        if self.range_factor_min > self.range_factor_max:
            raise ValueError(
                "range_factor_min must be lower than or equal to range_factor_max"
            )

        has_waiting_price = self.waiting_millimes_per_step is not None
        has_waiting_step = self.waiting_step_seconds is not None
        if has_waiting_price != has_waiting_step:
            raise ValueError(
                "waiting_millimes_per_step and waiting_step_seconds "
                "must both be set or both be null"
            )

        sorted_periods = sorted(
            self.traffic_multipliers,
            key=lambda period: period.start,
        )
        for previous, current in zip(sorted_periods, sorted_periods[1:]):
            if current.start < previous.end:
                raise ValueError("traffic multiplier periods must not overlap")

        return self
