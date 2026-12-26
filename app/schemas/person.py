from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.domain.enums import Sexo
from app.domain.name_utils import resolve_person_names
from app.domain.value_objects import DNI
from app.utils.phone import sanitize_phone


class PersonCreate(BaseModel):
    """DTO for registering a person (camper, teacher, staff)."""

    dni: str = Field(..., min_length=7, max_length=20)
    nombre_completo: Optional[str] = Field(default=None, max_length=200)
    apellido: Optional[str] = Field(default=None, max_length=120)
    nombre: Optional[str] = Field(default=None, max_length=120)
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = Field(default=None, max_length=255)
    tutor_nombre: Optional[str] = Field(default=None, max_length=200)
    tutor_telefono: Optional[str] = Field(default=None, max_length=50)
    telefono_personal: Optional[str] = Field(default=None, max_length=50)

    @field_validator("dni")
    @classmethod
    def normalize_and_validate_dni(cls, value: str) -> str:
        return DNI(value).value

    @field_validator("tutor_telefono", "telefono_personal", mode="before")
    @classmethod
    def sanitize_tutor_telefono(cls, value: object) -> Optional[str]:
        return sanitize_phone(value)

    @model_validator(mode="after")
    def ensure_names(self) -> "PersonCreate":
        ap, nom, full = resolve_person_names(
            self.nombre_completo, self.apellido, self.nombre
        )
        if len(full) < 2:
            raise ValueError(
                "Debe ingresar apellido y nombre (o nombre_completo)."
            )
        self.apellido = ap
        self.nombre = nom
        self.nombre_completo = full
        return self


class PersonResponse(BaseModel):
    """Serialized representation of a Person."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    dni: str
    nombre_completo: str
    apellido: Optional[str] = None
    nombre: Optional[str] = None
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono: Optional[str] = None
    telefono_personal: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
