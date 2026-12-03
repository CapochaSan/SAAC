from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Iterable, List, Optional

from app.domain.enums import EstadoPago, GrupoSanguineo, RolEvento, RoleName, Sexo
from app.domain.value_objects import DNI, DateRange, MoneyAmount


@dataclass
class RoleEntity:
    """Domain entity for an RBAC Role."""

    nombre: RoleName
    descripcion: Optional[str] = None
    id: Optional[int] = None


@dataclass
class UserEntity:
    """Domain entity for a system User with multi-role RBAC support."""

    username: str
    email: str
    nombre_completo: str
    hashed_password: str
    activo: bool = True
    roles: List[RoleEntity] = field(default_factory=list)
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    @property
    def role_names(self) -> List[RoleName]:
        return [role.nombre for role in self.roles]

    def has_role(self, role: RoleName) -> bool:
        return role in self.role_names

    def has_any_role(self, allowed_roles: Iterable[RoleName]) -> bool:
        allowed_set = set(allowed_roles)
        return any(role in allowed_set for role in self.role_names)


@dataclass
class EventEntity:
    """Domain entity for a Camp / Event."""

    nombre: str
    anio: int
    costo_base: Decimal
    fecha_inicio: date
    fecha_fin: date
    activo: bool = True
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.nombre = self.nombre.strip()
        validated_money = MoneyAmount(self.costo_base)
        self.costo_base = validated_money.amount
        DateRange(self.fecha_inicio, self.fecha_fin)

    @property
    def duration_days(self) -> int:
        return DateRange(self.fecha_inicio, self.fecha_fin).duration_days


@dataclass
class PersonEntity:
    """Domain entity for a Person (camper, teacher, staff)."""

    dni: str
    nombre_completo: str
    fecha_nacimiento: date
    sexo: Sexo
    direccion: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono: Optional[str] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.dni = DNI(self.dni).value
        self.nombre_completo = self.nombre_completo.strip()

    def age_on(self, reference_date: Optional[date] = None) -> int:
        ref = reference_date or date.today()
        years = ref.year - self.fecha_nacimiento.year
        if (ref.month, ref.day) < (
            self.fecha_nacimiento.month,
            self.fecha_nacimiento.day,
        ):
            years -= 1
        return years


@dataclass
class EnrollmentEntity:
    """Domain entity for an Event Enrollment (Inscripción)."""

    evento_id: int
    persona_id: int
    rol_evento: RolEvento = RolEvento.ACAMPANTE
    estado_pago: EstadoPago = EstadoPago.PENDIENTE
    va_colectivo_ida: bool = False
    va_colectivo_vuelta: bool = False
    obra_social: Optional[str] = None
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    alergias_condiciones: Optional[str] = None
    restriccion_alimentaria: Optional[str] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    persona: Optional[PersonEntity] = None

    @property
    def is_settled(self) -> bool:
        return self.estado_pago in {EstadoPago.PAGADO, EstadoPago.BECADO}
