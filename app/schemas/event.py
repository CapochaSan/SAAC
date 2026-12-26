from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    TypeAdapter,
    field_validator,
    model_validator,
)

_EMAIL_ADAPTER = TypeAdapter(EmailStr)

from app.domain.enums import EventStatus, RoleName


class EventCreate(BaseModel):
    """DTO for creating a new Camp / Event."""

    model_config = ConfigDict(populate_by_name=True)

    nombre: str = Field(..., min_length=3, max_length=150)
    anio: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("año", "anio"),
        serialization_alias="año",
        ge=2000,
        le=2100,
        description="Año del campamento o evento (se deduce de fecha_inicio si se omite).",
    )
    costo_base: Decimal = Field(..., ge=Decimal("0.00"), decimal_places=2)
    costo_profe: Optional[Decimal] = Field(
        default=None,
        ge=Decimal("0.00"),
        decimal_places=2,
        description="Tarifa preferencial/bonificada para Profes. Si se omite, equivale al 50% de costo_base.",
    )
    ubicacion: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Predio o localidad donde se realiza el campamento.",
    )
    fecha_inicio: date
    fecha_fin: date
    hora_inicio: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    hora_fin: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    sincronizar_agenda_sami: bool = False
    activo: bool = True

    @model_validator(mode="after")
    def validate_dates_and_year(self) -> "EventCreate":
        if self.fecha_fin < self.fecha_inicio:
            raise ValueError(
                "La fecha_fin no puede ser anterior a la fecha_inicio."
            )
        if self.anio is None:
            self.anio = self.fecha_inicio.year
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
    ubicacion: Optional[str] = None
    ubicacion_url: Optional[str] = None
    coordenadas: Optional[str] = None
    es_general_iglesia: bool = True
    ministerio_id: Optional[str] = None
    ministerio_nombre: Optional[str] = None
    creado_por_id: Optional[int] = None
    mi_rol: Optional[RoleName] = None
    fecha_inicio: date
    fecha_fin: date
    hora_inicio: Optional[str] = None
    hora_fin: Optional[str] = None
    sami_agenda_event_id: Optional[str] = None
    sincronizar_agenda_sami: bool = False
    permitir_solapamiento_cronograma: bool = True
    activo: bool
    status: EventStatus = EventStatus.ACTIVE
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class EventUpdate(BaseModel):
    """DTO for updating general details of an existing Camp / Event."""

    model_config = ConfigDict(populate_by_name=True)

    nombre: Optional[str] = Field(default=None, min_length=3, max_length=150)
    anio: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("año", "anio"),
        serialization_alias="año",
        ge=2000,
        le=2100,
    )
    ubicacion: Optional[str] = Field(default=None, max_length=255)
    ubicacion_url: Optional[str] = Field(default=None, max_length=500)
    coordenadas: Optional[str] = Field(default=None, max_length=80)
    es_general_iglesia: Optional[bool] = None
    ministerio_id: Optional[str] = Field(default=None, max_length=80)
    ministerio_nombre: Optional[str] = Field(default=None, max_length=150)
    costo_base: Optional[Decimal] = Field(
        default=None, ge=Decimal("0.00"), decimal_places=2
    )
    costo_profe: Optional[Decimal] = Field(
        default=None, ge=Decimal("0.00"), decimal_places=2
    )
    fecha_inicio: Optional[date] = None
    fecha_fin: Optional[date] = None
    hora_inicio: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    hora_fin: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    sincronizar_agenda_sami: Optional[bool] = None
    permitir_solapamiento_cronograma: Optional[bool] = None

    @model_validator(mode="after")
    def validate_dates_if_both_provided(self) -> "EventUpdate":
        if (
            self.fecha_inicio is not None
            and self.fecha_fin is not None
            and self.fecha_fin < self.fecha_inicio
        ):
            raise ValueError(
                "La fecha_fin no puede ser anterior a la fecha_inicio."
            )
        return self


class EventStatusUpdate(BaseModel):
    """DTO for toggling an Event between ACTIVE and ARCHIVED."""

    status: EventStatus


class EventInvitationCreate(BaseModel):
    """DTO to invite an existing user or email address to collaborate on an Event."""

    email: str = Field(..., min_length=3, max_length=255)
    rol: RoleName = Field(
        default=RoleName.PROFE,
        description="Rol dentro del campamento (Admin, Tesorero, Profe, Cocina, Medico, EncargadoPieza).",
    )

    @field_validator("email")
    @classmethod
    def validate_email_with_local_admin_exception(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned == "administrador@saac":
            return cleaned
        return str(_EMAIL_ADAPTER.validate_python(cleaned)).lower()


class EventCollaboratorResponse(BaseModel):
    """Active user with access to an Event."""

    user_id: int
    nombre_completo: str
    email: str
    avatar_url: Optional[str] = None
    is_external: bool = False
    rol: RoleName
    es_creador: bool = False
    created_at: Optional[datetime] = None


class EventInvitationResponse(BaseModel):
    """Invitation record (ACCEPTED if user already existed, or PENDING)."""

    id: int
    evento_id: int
    email: str
    rol: RoleName
    estado: str
    created_at: Optional[datetime] = None
    accepted_at: Optional[datetime] = None


class EventCollaboratorsListResponse(BaseModel):
    """Full collaborator roster + pending invitations for an Event."""

    evento_id: int
    colaboradores: List[EventCollaboratorResponse] = Field(default_factory=list)
    invitaciones_pendientes: List[EventInvitationResponse] = Field(
        default_factory=list
    )
