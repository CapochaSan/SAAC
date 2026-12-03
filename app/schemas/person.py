from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.enums import Sexo
from app.domain.value_objects import DNI


class PersonCreate(BaseModel):
    """DTO for registering a person (camper, teacher, staff)."""

    dni: str = Field(..., min_length=7, max_length=20)
    nombre_completo: str = Field(..., min_length=2, max_length=200)
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = Field(default=None, max_length=255)
    tutor_nombre: Optional[str] = Field(default=None, max_length=200)
    tutor_telefono: Optional[str] = Field(default=None, max_length=50)

    @field_validator("dni")
    @classmethod
    def normalize_and_validate_dni(cls, value: str) -> str:
        return DNI(value).value


class PersonResponse(BaseModel):
    """Serialized representation of a Person."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    dni: str
    nombre_completo: str
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
