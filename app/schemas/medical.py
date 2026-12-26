from datetime import date, datetime
from typing import Dict, List, Optional

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from app.domain.enums import EstadoInscripcion, GrupoSanguineo, RolEvento, Sexo
from app.domain.value_objects import DNI
from app.utils.phone import sanitize_phone


def _clean_optional_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


def _normalize_blood_type(value: object) -> object:
    if value is None or isinstance(value, GrupoSanguineo):
        return value
    if isinstance(value, str):
        cleaned = value.strip().replace(" ", "").upper()
        if not cleaned:
            return None
        mapping = {
            "A+": GrupoSanguineo.A_POS,
            "A-": GrupoSanguineo.A_NEG,
            "B+": GrupoSanguineo.B_POS,
            "B-": GrupoSanguineo.B_NEG,
            "AB+": GrupoSanguineo.AB_POS,
            "AB-": GrupoSanguineo.AB_NEG,
            "O+": GrupoSanguineo.O_POS,
            "O-": GrupoSanguineo.O_NEG,
            "0+": GrupoSanguineo.O_POS,
            "0-": GrupoSanguineo.O_NEG,
            "DESCONOCIDO": GrupoSanguineo.DESCONOCIDO,
            "NOSABE": GrupoSanguineo.DESCONOCIDO,
            "NOSE": GrupoSanguineo.DESCONOCIDO,
        }
        if cleaned in mapping:
            return mapping[cleaned]
    return value


def _normalize_sexo(value: object) -> object:
    if isinstance(value, Sexo):
        return value
    if isinstance(value, str):
        cleaned = value.strip().lower()
        if cleaned in {"m", "masculino", "varon", "varón", "hombre"}:
            return Sexo.MASCULINO
        if cleaned in {"f", "femenino", "mujer"}:
            return Sexo.FEMENINO
        if cleaned in {"o", "otro", "x", "no binario"}:
            return Sexo.OTRO
    return value


def _normalize_bool(value: object) -> object:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        cleaned = value.strip().lower()
        if cleaned in {"si", "sí", "yes", "true", "1"}:
            return True
        if cleaned in {"no", "false", "0", ""}:
            return False
    return value


class MedicalRecordUpdate(BaseModel):
    """DTO for creating or manually updating a participant's Medical Record."""

    obra_social: Optional[str] = Field(default=None, max_length=150)
    numero_afiliado: Optional[str] = Field(default=None, max_length=100)
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias: Optional[str] = Field(default=None, max_length=2000)
    afecciones_cardiacas: Optional[str] = Field(default=None, max_length=1000)
    afecciones_asmaticas: Optional[str] = Field(default=None, max_length=1000)
    condiciones_aire_libre: Optional[str] = Field(default=None, max_length=1500)
    restricciones_alimentarias: Optional[str] = Field(
        default=None, max_length=1500
    )
    menu_especial: Optional[str] = Field(default=None, max_length=200)
    tutor_nombre: Optional[str] = Field(default=None, max_length=200)
    tutor_telefono_emergencia: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices(
            "tutor_telefono_emergencia", "tutor_telefono"
        ),
        max_length=50,
    )
    dni_dorso_url: Optional[str] = Field(default=None, max_length=500)
    dni_reverso_url: Optional[str] = Field(default=None, max_length=500)
    observaciones_medicas: Optional[str] = Field(default=None, max_length=2000)

    model_config = ConfigDict(populate_by_name=True)

    @field_validator("grupo_sanguineo", mode="before")
    @classmethod
    def validate_blood_group(cls, value: object) -> object:
        return _normalize_blood_type(value)

    @field_validator("tutor_telefono_emergencia", mode="before")
    @classmethod
    def sanitize_tutor_telefono_emergencia(cls, value: object) -> Optional[str]:
        return sanitize_phone(value)

    @field_validator(
        "obra_social",
        "numero_afiliado",
        "alergias",
        "afecciones_cardiacas",
        "afecciones_asmaticas",
        "condiciones_aire_libre",
        "restricciones_alimentarias",
        "menu_especial",
        "tutor_nombre",
        "tutor_telefono_emergencia",
        "dni_dorso_url",
        "dni_reverso_url",
        "observaciones_medicas",
        mode="before",
    )
    @classmethod
    def strip_optional_strings(cls, value: object) -> object:
        if isinstance(value, str):
            return _clean_optional_text(value)
        return value


class MedicalRecordResponse(BaseModel):
    """Serialized representation of a participant's Medical Record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    persona_id: int
    obra_social: Optional[str] = None
    numero_afiliado: Optional[str] = None
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias: Optional[str] = None
    afecciones_cardiacas: Optional[str] = None
    afecciones_asmaticas: Optional[str] = None
    condiciones_aire_libre: Optional[str] = None
    restricciones_alimentarias: Optional[str] = None
    menu_especial: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono_emergencia: Optional[str] = None
    dni_dorso_url: Optional[str] = None
    dni_reverso_url: Optional[str] = None
    observaciones_medicas: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class EventMedicalRecordItem(BaseModel):
    """Medical record view for an enrolled event participant (excludes financial data)."""

    model_config = ConfigDict(from_attributes=True)

    inscripcion_id: int
    evento_id: int
    persona_id: int
    dni: str
    nombre_completo: str
    fecha_nacimiento: date
    edad: int
    sexo: Sexo
    rol_evento: RolEvento
    estado_inscripcion: EstadoInscripcion
    ficha_medica: Optional[MedicalRecordResponse] = None


class EventMedicalRecordsResponse(BaseModel):
    """List of medical records for an event."""

    evento_id: int
    total: int
    items: List[EventMedicalRecordItem] = Field(default_factory=list)


class KitchenParticipantItem(BaseModel):
    """Participant entry in the Kitchen Summary report (zero financial fields)."""

    model_config = ConfigDict(from_attributes=True)

    inscripcion_id: int
    persona_id: int
    dni: str
    nombre_completo: str
    edad: int
    rol_evento: RolEvento
    menu_especial: Optional[str] = None
    restricciones_alimentarias: Optional[str] = None
    alergias: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono_emergencia: Optional[str] = None


class KitchenSummaryResponse(BaseModel):
    """Consolidated report for the Kitchen team (dietary restrictions & special menus)."""

    model_config = ConfigDict(from_attributes=True)

    evento_id: int
    evento_nombre: str
    total_inscriptos: int
    total_con_restricciones_o_menu_especial: int
    resumen_por_categoria: Dict[str, int] = Field(default_factory=dict)
    participantes: List[KitchenParticipantItem] = Field(default_factory=list)


class GoogleFormsWebhookPayload(BaseModel):
    """Incoming payload from Google Forms (Apps Script / Webhook) for CU-01 ingestion."""

    model_config = ConfigDict(populate_by_name=True)

    evento_id: Optional[int] = Field(
        default=None,
        gt=0,
        description="ID del evento destino. Si se omite, se asocia automáticamente al evento activo más reciente.",
    )
    dni: str = Field(..., min_length=7, max_length=20)
    nombre_completo: str = Field(
        ...,
        validation_alias=AliasChoices("nombre_completo", "apellido_nombre"),
        min_length=2,
        max_length=200,
    )
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = Field(default=None, max_length=255)
    rol_evento: RolEvento = RolEvento.ACAMPANTE

    # Transporte
    va_colectivo_ida: bool = False
    va_colectivo_vuelta: bool = False

    # Ficha médica y restricciones
    obra_social: Optional[str] = Field(default=None, max_length=150)
    numero_afiliado: Optional[str] = Field(default=None, max_length=100)
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias: Optional[str] = Field(default=None, max_length=2000)
    afecciones_cardiacas: Optional[str] = Field(default=None, max_length=1000)
    afecciones_asmaticas: Optional[str] = Field(default=None, max_length=1000)
    condiciones_aire_libre: Optional[str] = Field(default=None, max_length=1500)
    restricciones_alimentarias: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices(
            "restricciones_alimentarias", "restriccion_alimentaria"
        ),
        max_length=1500,
    )
    menu_especial: Optional[str] = Field(default=None, max_length=200)

    # Tutor responsable
    tutor_nombre: Optional[str] = Field(default=None, max_length=200)
    tutor_telefono_emergencia: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices(
            "tutor_telefono_emergencia", "tutor_telefono"
        ),
        max_length=50,
    )

    # Documentación digital (Supabase Storage)
    dni_dorso_url: Optional[str] = Field(default=None, max_length=500)
    dni_reverso_url: Optional[str] = Field(default=None, max_length=500)
    observaciones_medicas: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("dni")
    @classmethod
    def clean_and_validate_dni(cls, value: str) -> str:
        return DNI(value).value

    @field_validator("sexo", mode="before")
    @classmethod
    def validate_sexo(cls, value: object) -> object:
        return _normalize_sexo(value)

    @field_validator("grupo_sanguineo", mode="before")
    @classmethod
    def validate_blood_group(cls, value: object) -> object:
        return _normalize_blood_type(value)

    @field_validator("va_colectivo_ida", "va_colectivo_vuelta", mode="before")
    @classmethod
    def validate_transport_flags(cls, value: object) -> object:
        return _normalize_bool(value)

    @field_validator(
        "direccion",
        "obra_social",
        "numero_afiliado",
        "alergias",
        "afecciones_cardiacas",
        "afecciones_asmaticas",
        "condiciones_aire_libre",
        "restricciones_alimentarias",
        "menu_especial",
        "tutor_nombre",
        "tutor_telefono_emergencia",
        "dni_dorso_url",
        "dni_reverso_url",
        "observaciones_medicas",
        mode="before",
    )
    @classmethod
    def strip_optional_fields(cls, value: object) -> object:
        if isinstance(value, str):
            return _clean_optional_text(value)
        return value


class WebhookAcceptedResponse(BaseModel):
    """Immediate 202 Accepted response returned when a Google Forms payload is queued."""

    status: str = "accepted"
    message: str
    dni: str
    evento_id: Optional[int] = None
