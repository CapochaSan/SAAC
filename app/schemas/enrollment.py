from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.enums import EstadoPago, GrupoSanguineo, RolEvento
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
    estado_pago: EstadoPago = EstadoPago.PENDIENTE
    va_colectivo_ida: bool = False
    va_colectivo_vuelta: bool = False
    obra_social: Optional[str] = Field(default=None, max_length=150)
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias_condiciones: Optional[str] = Field(default=None, max_length=2000)
    restriccion_alimentaria: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_person_reference(self) -> "EnrollmentCreate":
        if (self.persona_id is None and self.persona is None) or (
            self.persona_id is not None and self.persona is not None
        ):
            raise ValueError(
                "Debe especificar exactamente uno de: 'persona_id' o 'persona'."
            )
        return self


class EnrollmentResponse(BaseModel):
    """Serialized representation of an Enrollment (Inscripción)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    persona_id: int
    rol_evento: RolEvento
    estado_pago: EstadoPago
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
