from __future__ import annotations

from datetime import date, datetime
from typing import Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ActivityCategoryCreate(BaseModel):
    nombre: str = Field(..., min_length=2, max_length=80)
    color: str = Field(default="#2D6A4F", pattern=r"^#[0-9A-Fa-f]{6}$")
    icono: str = Field(default="Clock", min_length=1, max_length=50)
    orden: int = Field(default=0, ge=0, le=999)


class ActivityCategoryUpdate(BaseModel):
    nombre: Optional[str] = Field(default=None, min_length=2, max_length=80)
    color: Optional[str] = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    icono: Optional[str] = Field(default=None, min_length=1, max_length=50)
    orden: Optional[int] = Field(default=None, ge=0, le=999)


class ActivityCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    nombre: str
    color: str
    icono: str
    orden: int


class ScheduleActivityCreate(BaseModel):
    categoria_id: Optional[int] = None
    titulo: str = Field(..., min_length=2, max_length=160)
    descripcion: Optional[str] = None
    fecha: date
    hora_inicio: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    hora_fin: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    ubicacion: Optional[str] = Field(default=None, max_length=150)
    responsable: Optional[str] = Field(default=None, max_length=120)
    notas: Optional[str] = None

    @model_validator(mode="after")
    def validate_times(self) -> "ScheduleActivityCreate":
        if self.hora_fin <= self.hora_inicio:
            raise ValueError("La hora de fin debe ser posterior a la hora de inicio.")
        return self


class ScheduleActivityUpdate(BaseModel):
    categoria_id: Optional[int] = None
    clear_categoria: bool = False
    titulo: Optional[str] = Field(default=None, min_length=2, max_length=160)
    descripcion: Optional[str] = None
    fecha: Optional[date] = None
    hora_inicio: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    hora_fin: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    ubicacion: Optional[str] = Field(default=None, max_length=150)
    responsable: Optional[str] = Field(default=None, max_length=120)
    notas: Optional[str] = None


class ScheduleActivityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    categoria_id: Optional[int] = None
    titulo: str
    descripcion: Optional[str] = None
    fecha: date
    hora_inicio: str
    hora_fin: str
    ubicacion: Optional[str] = None
    responsable: Optional[str] = None
    notas: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ScheduleSettingsUpdate(BaseModel):
    permitir_solapamiento_cronograma: Optional[bool] = None
    cronograma_hitos_por_dia: Optional[Dict[str, List[str]]] = None

    @field_validator("cronograma_hitos_por_dia")
    @classmethod
    def validate_hitos(
        cls, value: Optional[Dict[str, List[str]]]
    ) -> Optional[Dict[str, List[str]]]:
        if value is None:
            return None
        cleaned: Dict[str, List[str]] = {}
        for day_iso, icons in value.items():
            if not isinstance(icons, list):
                raise ValueError("Los hitos por día deben ser una lista.")
            uniq: List[str] = []
            for ic in icons:
                s = str(ic).strip()
                if s and s not in uniq:
                    uniq.append(s)
            if len(uniq) > 4:
                raise ValueError("Se permiten como máximo 4 hitos por día.")
            cleaned[str(day_iso).strip()] = uniq
        return cleaned


class EventScheduleResponse(BaseModel):
    permitir_solapamiento_cronograma: bool
    cronograma_hitos_por_dia: Dict[str, List[str]] = Field(default_factory=dict)
    categories: List[ActivityCategoryResponse]
    activities: List[ScheduleActivityResponse]
