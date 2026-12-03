from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, model_validator


class EventCreate(BaseModel):
    """DTO for creating a new Camp / Event."""

    model_config = ConfigDict(populate_by_name=True)

    nombre: str = Field(..., min_length=3, max_length=150)
    anio: int = Field(
        ...,
        validation_alias=AliasChoices("año", "anio"),
        serialization_alias="año",
        ge=2000,
        le=2100,
        description="Año del campamento o evento.",
    )
    costo_base: Decimal = Field(..., ge=Decimal("0.00"), decimal_places=2)
    costo_profe: Optional[Decimal] = Field(
        default=None,
        ge=Decimal("0.00"),
        decimal_places=2,
        description="Tarifa preferencial/bonificada para Profes. Si se omite, equivale al 50% de costo_base.",
    )
    fecha_inicio: date
    fecha_fin: date
    activo: bool = True

    @model_validator(mode="after")
    def validate_dates(self) -> "EventCreate":
        if self.fecha_fin < self.fecha_inicio:
            raise ValueError(
                "La fecha_fin no puede ser anterior a la fecha_inicio."
            )
        return self


class EventResponse(BaseModel):
    """Serialized representation of a Camp / Event."""

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    nombre: str
    anio: int = Field(
        ...,
        validation_alias=AliasChoices("año", "anio"),
        serialization_alias="año",
    )
    costo_base: Decimal
    costo_profe: Optional[Decimal] = None
    fecha_inicio: date
    fecha_fin: date
    activo: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
