import unicodedata
from datetime import datetime
from typing import List, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.domain.enums import RolEvento, Sexo, TipoGrupo


def normalize_tipo_grupo(value: object) -> object:
    """Normalize accent/case variants of TipoGrupo (e.g. EQUIPO_COMPETICIóN)."""
    if isinstance(value, TipoGrupo):
        return value
    if isinstance(value, str):
        decomposed = unicodedata.normalize("NFKD", value)
        ascii_upper = (
            "".join(ch for ch in decomposed if not unicodedata.combining(ch))
            .strip()
            .upper()
            .replace(" ", "_")
        )
        try:
            return TipoGrupo(ascii_upper)
        except ValueError:
            return value
    return value


class SubgroupAssignmentItem(BaseModel):
    """Single participant assignment to a subgroup dimension."""

    inscripcion_id: int = Field(..., gt=0)
    tipo_grupo: TipoGrupo
    nombre_grupo: str = Field(..., min_length=2, max_length=150)
    color: Optional[str] = Field(
        default=None,
        max_length=30,
        description="Color HEX (ej. '#EF4444') o preset para el equipo/sub-grupo.",
    )
    es_capitan: bool = False
    cupo_maximo: Optional[int] = Field(
        default=None,
        gt=0,
        le=200,
        description="Cupo máximo de camas/integrantes (obligatorio respetar en HABITACION).",
    )
    sexo_permitido: Optional[Sexo] = Field(
        default=None,
        description="Sexo permitido para HABITACION (si se omite, se deduce del primer integrante).",
    )
    profe_responsable_id: Optional[int] = Field(
        default=None,
        gt=0,
        description="ID de Persona del Profesor/Tutor responsable (ej. para DEVOCIONAL).",
    )
    notas: Optional[str] = Field(default=None, max_length=500)

    @field_validator("tipo_grupo", mode="before")
    @classmethod
    def validate_tipo_grupo(cls, value: object) -> object:
        return normalize_tipo_grupo(value)

    @field_validator("nombre_grupo")
    @classmethod
    def strip_group_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El nombre del grupo debe tener al menos 2 caracteres.")
        return cleaned

    @model_validator(mode="after")
    def validate_captain_only_on_teams(self) -> "SubgroupAssignmentItem":
        if (
            self.es_capitan
            and self.tipo_grupo != TipoGrupo.EQUIPO_COMPETICION
        ):
            raise ValueError(
                "La designación de Capitán (es_capitan=True) solo aplica a grupos de tipo EQUIPO_COMPETICION."
            )
        return self


class SubgroupAssignRequest(BaseModel):
    """Supports both bulk (``asignaciones``) and single-item subgroup assignment."""

    asignaciones: Optional[List[SubgroupAssignmentItem]] = Field(
        default=None,
        min_length=1,
    )

    # Single-assignment convenience fields (when not sending ``asignaciones``)
    inscripcion_id: Optional[int] = Field(default=None, gt=0)
    tipo_grupo: Optional[TipoGrupo] = None
    nombre_grupo: Optional[str] = Field(default=None, min_length=2, max_length=150)
    color: Optional[str] = Field(default=None, max_length=30)
    es_capitan: bool = False
    cupo_maximo: Optional[int] = Field(default=None, gt=0, le=200)
    sexo_permitido: Optional[Sexo] = None
    profe_responsable_id: Optional[int] = Field(default=None, gt=0)
    notas: Optional[str] = Field(default=None, max_length=500)

    @field_validator("tipo_grupo", mode="before")
    @classmethod
    def validate_single_tipo_grupo(cls, value: object) -> object:
        if value is None:
            return None
        return normalize_tipo_grupo(value)

    @model_validator(mode="after")
    def resolve_items(self) -> "SubgroupAssignRequest":
        if self.asignaciones is not None:
            return self
        if (
            self.inscripcion_id is None
            or self.tipo_grupo is None
            or self.nombre_grupo is None
        ):
            raise ValueError(
                "Debe enviar 'asignaciones' (lista) o los campos individuales: "
                "'inscripcion_id', 'tipo_grupo' y 'nombre_grupo'."
            )
        # Validate single item using SubgroupAssignmentItem rules
        single = SubgroupAssignmentItem(
            inscripcion_id=self.inscripcion_id,
            tipo_grupo=self.tipo_grupo,
            nombre_grupo=self.nombre_grupo,
            color=self.color,
            es_capitan=self.es_capitan,
            cupo_maximo=self.cupo_maximo,
            sexo_permitido=self.sexo_permitido,
            profe_responsable_id=self.profe_responsable_id,
            notas=self.notas,
        )
        self.asignaciones = [single]
        return self


class GroupAssignmentResponse(BaseModel):
    """Serialized representation of a saved Subgroup Assignment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    inscripcion_id: int
    tipo_grupo: TipoGrupo
    nombre_grupo: str
    color: Optional[str] = None
    es_capitan: bool
    cupo_maximo: Optional[int] = None
    sexo_permitido: Optional[Sexo] = None
    profe_responsable_id: Optional[int] = None
    notas: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class SubgroupAssignResponse(BaseModel):
    """Response returned after bulk or individual subgroup assignment."""

    evento_id: int
    total_asignados: int
    asignaciones: List[GroupAssignmentResponse] = Field(default_factory=list)


class SubgroupUnassignRequest(BaseModel):
    """Bulk or single removal of participants from a subgroup dimension."""

    tipo_grupo: TipoGrupo
    inscripcion_ids: List[int] = Field(..., min_length=1)

    @field_validator("tipo_grupo", mode="before")
    @classmethod
    def validate_tipo_grupo(cls, value: object) -> object:
        return normalize_tipo_grupo(value)

    @field_validator("inscripcion_ids")
    @classmethod
    def validate_positive_ids(cls, value: List[int]) -> List[int]:
        if any(item <= 0 for item in value):
            raise ValueError("Todos los inscripcion_ids deben ser positivos.")
        return list(dict.fromkeys(value))


class SubgroupUnassignResponse(BaseModel):
    """Response returned after removing participants from a subgroup dimension."""

    evento_id: int
    tipo_grupo: TipoGrupo
    total_removidos: int
    inscripcion_ids: List[int] = Field(default_factory=list)


class GroupMemberResponse(BaseModel):
    """Participant member inside a formed subgroup."""

    model_config = ConfigDict(from_attributes=True)

    asignacion_id: int
    inscripcion_id: int
    persona_id: int
    dni: str
    nombre_completo: str
    sexo: Sexo
    edad: int
    rol_evento: RolEvento
    es_capitan: bool = False
    notas: Optional[str] = None


class SubgroupSummaryResponse(BaseModel):
    """Consolidated view of a single subgroup with gender balance and captains."""

    model_config = ConfigDict(from_attributes=True)

    tipo_grupo: TipoGrupo
    nombre_grupo: str
    color: Optional[str] = None
    total_integrantes: int
    cantidad_masculino: int
    cantidad_femenino: int
    cantidad_otro: int
    cupo_maximo: Optional[int] = None
    lugares_disponibles: Optional[int] = None
    sexo_permitido: Optional[Sexo] = None
    profe_responsable_id: Optional[int] = None
    capitanes: List[str] = Field(default_factory=list)
    integrantes: List[GroupMemberResponse] = Field(default_factory=list)


class EventSubgroupsResponse(BaseModel):
    """All formed groups of a given dimension for an Event."""

    evento_id: int
    tipo_grupo: TipoGrupo
    total_grupos: int
    total_integrantes: int
    grupos: List[SubgroupSummaryResponse] = Field(default_factory=list)


class TeamRenameRequest(BaseModel):
    """DTO for renaming and/or changing the color of a competition team."""

    nuevo_nombre: str = Field(..., min_length=2, max_length=150)
    color: Optional[str] = Field(
        default=None,
        max_length=30,
        description="Color HEX (ej. '#EF4444') para identificar visualmente al equipo.",
    )

    @field_validator("nuevo_nombre")
    @classmethod
    def clean_new_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError(
                "El nuevo nombre del equipo debe tener al menos 2 caracteres."
            )
        return cleaned


class TeamRenameResponse(BaseModel):
    """Result of renaming/recoloring a competition team."""

    evento_id: int
    nombre_anterior: str
    nombre_nuevo: str
    color: Optional[str] = None
    integrantes_actualizados: int
