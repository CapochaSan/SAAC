from datetime import date, datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import RolEvento


class TransportLogisticsUpdate(BaseModel):
    """DTO for updating individual bus transport confirmation (Ida / Vuelta)."""

    viaja_ida: bool = True
    viaja_vuelta: bool = True
    check_in_ida: bool = False
    check_in_vuelta: bool = False
    observaciones: Optional[str] = Field(default=None, max_length=500)


class TransportLogisticsResponse(BaseModel):
    """Serialized representation of individual bus transport logistics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    inscripcion_id: int
    evento_id: int
    viaja_ida: bool
    viaja_vuelta: bool
    check_in_ida: bool
    check_in_vuelta: bool
    observaciones: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class InsuranceRosterRowResponse(BaseModel):
    """Exact row structure required by insurance companies (RF-5.2)."""

    model_config = ConfigDict(from_attributes=True)

    numero_orden: int
    apellido_nombre: str
    dni: str
    fecha_nacimiento: date
    edad: int


class InsuranceRosterResponse(BaseModel):
    """Alphabetically sorted Insurance Roster (Planilla para el Seguro)."""

    model_config = ConfigDict(from_attributes=True)

    evento_id: int
    evento_nombre: str
    fecha_inicio: date
    fecha_fin: date
    total_asegurados: int
    filas: List[InsuranceRosterRowResponse] = Field(default_factory=list)


class TransportParticipantResponse(BaseModel):
    """Single participant row for tactile Bus Check-In roster."""

    model_config = ConfigDict(from_attributes=True)

    inscripcion_id: int
    persona_id: int
    nombre_completo: str
    dni: str
    rol_evento: RolEvento
    viaja_ida: bool
    viaja_vuelta: bool
    check_in_ida: bool
    check_in_vuelta: bool
    tutor_nombre: Optional[str] = None
    tutor_telefono: Optional[str] = None
    observaciones: Optional[str] = None


class TransportRosterResponse(BaseModel):
    """Bus transport roster with Ida/Vuelta totals and check-in counters."""

    evento_id: int
    total_inscriptos: int
    total_viaja_ida: int
    total_viaja_vuelta: int
    total_check_in_ida: int
    total_check_in_vuelta: int
    participantes: List[TransportParticipantResponse] = Field(
        default_factory=list
    )
