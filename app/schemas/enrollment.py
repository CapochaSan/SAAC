from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    GrupoSanguineo,
    RolEvento,
    Sexo,
)
from app.schemas.person import PersonCreate, PersonResponse


class EnrollmentCreate(BaseModel):
    """DTO for enrolling a person in an event.

    Supports either referencing an existing ``persona_id`` or sending an inline
    ``persona`` object to create and enroll the person in a single atomic request.
    """

    evento_id: int = Field(..., gt=0)
    persona_id: Optional[int] = Field(default=None, gt=0)
    persona: Optional[PersonCreate] = None

    rol_evento: RolEvento = RolEvento.ACAMPANTE
    estado_pago: Optional[EstadoPago] = None
    tarifa_asignada: Optional[Decimal] = Field(
        default=None,
        ge=Decimal("0.00"),
        decimal_places=2,
        description="Sobreescritura manual de tarifa al inscribir (requiere tarifa_override_motivo).",
    )
    tarifa_override_motivo: Optional[str] = Field(
        default=None,
        max_length=500,
        description="Motivo obligatorio si se sobreescribe la tarifa asignada manualmente.",
    )
    va_colectivo_ida: bool = False
    va_colectivo_vuelta: bool = False
    obra_social: Optional[str] = Field(default=None, max_length=150)
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias_condiciones: Optional[str] = Field(default=None, max_length=2000)
    restriccion_alimentaria: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_enrollment_rules(self) -> "EnrollmentCreate":
        if (self.persona_id is None and self.persona is None) or (
            self.persona_id is not None and self.persona is not None
        ):
            raise ValueError(
                "Debe especificar exactamente uno de: 'persona_id' o 'persona'."
            )
        if self.tarifa_asignada is not None and (
            not self.tarifa_override_motivo
            or not self.tarifa_override_motivo.strip()
        ):
            raise ValueError(
                "Debe indicar un 'tarifa_override_motivo' obligatorio al sobreescribir la tarifa manualmente."
            )
        return self


class EnrollmentResponse(BaseModel):
    """Serialized representation of an Enrollment (Inscripción)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    persona_id: int
    rol_evento: RolEvento
    estado_inscripcion: EstadoInscripcion = EstadoInscripcion.PENDIENTE
    estado_pago: EstadoPago
    tarifa_asignada: Decimal
    tarifa_override_motivo: Optional[str] = None
    tarifa_override_por_id: Optional[int] = None
    tarifa_override_at: Optional[datetime] = None
    va_colectivo_ida: bool
    va_colectivo_vuelta: bool
    obra_social: Optional[str] = None
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias_condiciones: Optional[str] = None
    restriccion_alimentaria: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    persona: Optional[PersonResponse] = None


class EnrollmentListResponse(BaseModel):
    """Paginated & filtered list of enrollments for an event."""

    evento_id: int
    total: int
    items: List[EnrollmentResponse]


class EnrollmentUpdate(BaseModel):
    """DTO to edit a registered camper's personal data & camp enrollment details."""

    # Person fields
    nombre_completo: Optional[str] = Field(default=None, min_length=2, max_length=200)
    apellido: Optional[str] = Field(default=None, min_length=1, max_length=120)
    nombre: Optional[str] = Field(default=None, min_length=1, max_length=120)
    dni: Optional[str] = Field(default=None, min_length=6, max_length=20)
    fecha_nacimiento: Optional[date] = None
    sexo: Optional[Sexo] = None
    direccion: Optional[str] = Field(default=None, max_length=255)
    tutor_nombre: Optional[str] = Field(default=None, max_length=200)
    tutor_telefono: Optional[str] = Field(default=None, max_length=50)

    # Enrollment fields
    rol_evento: Optional[RolEvento] = None
    estado_inscripcion: Optional[EstadoInscripcion] = None
    va_colectivo_ida: Optional[bool] = None
    va_colectivo_vuelta: Optional[bool] = None


class EnrollmentAttendanceUpdate(BaseModel):
    """Toggle whether a participant attends or is marked 'No asiste' (Cancelada)."""

    asiste: bool
