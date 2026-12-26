from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Dict, Iterable, List, Optional

from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    EventStatus,
    ExpenseCategory,
    GrupoSanguineo,
    MetodoPago,
    RolEvento,
    RoleName,
    Sexo,
    TipoGrupo,
    TipoMovimientoFinanciero,
)
from app.domain.financial_rules import DEFAULT_PROFE_TARIFF_FACTOR, quantize_money
from app.domain.name_utils import resolve_person_names
from app.domain.value_objects import (
    DNI,
    DateRange,
    MoneyAmount,
    PositiveMoneyAmount,
)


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
    is_external: bool = False
    avatar_url: Optional[str] = None
    google_sub: Optional[str] = None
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
    status: EventStatus = EventStatus.ACTIVE
    costo_profe: Optional[Decimal] = None
    ubicacion: Optional[str] = None
    ubicacion_url: Optional[str] = None
    coordenadas: Optional[str] = None
    es_general_iglesia: bool = True
    ministerio_id: Optional[str] = None
    ministerio_nombre: Optional[str] = None
    creado_por_id: Optional[int] = None
    mi_rol: Optional[RoleName] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.nombre = self.nombre.strip()
        self.costo_base = MoneyAmount(self.costo_base).amount
        if self.costo_profe is not None:
            self.costo_profe = MoneyAmount(self.costo_profe).amount
        DateRange(self.fecha_inicio, self.fecha_fin)

    @property
    def tarifa_profe_efectiva(self) -> Decimal:
        if self.costo_profe is not None:
            return self.costo_profe
        return quantize_money(self.costo_base * DEFAULT_PROFE_TARIFF_FACTOR)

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
    apellido: Optional[str] = None
    nombre: Optional[str] = None
    direccion: Optional[str] = None
    tutor_nombre: Optional[str] = None
    tutor_telefono: Optional[str] = None
    telefono_personal: Optional[str] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.dni = DNI(self.dni).value
        ap, nom, full = resolve_person_names(
            self.nombre_completo, self.apellido, self.nombre
        )
        self.apellido = ap
        self.nombre = nom
        self.nombre_completo = full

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
class MedicalRecordEntity:
    """Domain entity for a Person's sensitive Medical Record (Ficha Médica)."""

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
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    @property
    def condiciones_consolidadas(self) -> Optional[str]:
        parts = [
            f"Alergias: {self.alergias}" if self.alergias else None,
            (
                f"Cardíacas: {self.afecciones_cardiacas}"
                if self.afecciones_cardiacas
                else None
            ),
            (
                f"Asmáticas: {self.afecciones_asmaticas}"
                if self.afecciones_asmaticas
                else None
            ),
            (
                f"Aire libre: {self.condiciones_aire_libre}"
                if self.condiciones_aire_libre
                else None
            ),
        ]
        filtered = [part for part in parts if part]
        return " | ".join(filtered) if filtered else None


@dataclass
class EnrollmentEntity:
    """Domain entity for an Event Enrollment (Inscripción)."""

    evento_id: int
    persona_id: int
    rol_evento: RolEvento = RolEvento.ACAMPANTE
    estado_inscripcion: EstadoInscripcion = EstadoInscripcion.PENDIENTE
    estado_pago: EstadoPago = EstadoPago.SIN_SALDO_A_FAVOR
    tarifa_asignada: Decimal = Decimal("0.00")
    tarifa_override_motivo: Optional[str] = None
    tarifa_override_por_id: Optional[int] = None
    tarifa_override_at: Optional[datetime] = None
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

    def __post_init__(self) -> None:
        self.tarifa_asignada = MoneyAmount(self.tarifa_asignada).amount

    @property
    def is_settled(self) -> bool:
        return self.estado_pago in {
            EstadoPago.COMPLETAMENTE_PAGO,
            EstadoPago.PAGADO,
            EstadoPago.BECADO,
        }


@dataclass
class EventMedicalRecordEntity:
    """Projection joining an Event Enrollment, Person, and Medical Record (no financial data)."""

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
    ficha_medica: Optional[MedicalRecordEntity] = None


@dataclass
class KitchenParticipantEntity:
    """Kitchen-focused projection for participants requiring special menus or with food allergies."""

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


@dataclass
class KitchenSummaryEntity:
    """Consolidated Kitchen summary report for an Event (strictly excludes financial info)."""

    evento_id: int
    evento_nombre: str
    total_inscriptos: int
    total_con_restricciones_o_menu_especial: int
    resumen_por_categoria: Dict[str, int] = field(default_factory=dict)
    participantes: List[KitchenParticipantEntity] = field(default_factory=list)


@dataclass
class PaymentEntity:
    """Domain entity for a direct payment (Efectivo / Transferencia)."""

    inscripcion_id: int
    evento_id: int
    monto: Decimal
    metodo_pago: MetodoPago
    fecha_pago: date
    comprobante: Optional[str] = None
    observaciones: Optional[str] = None
    registrado_por_id: Optional[int] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.monto = PositiveMoneyAmount(self.monto).amount


@dataclass
class SalesCreditEntity:
    """Domain entity for a self-financing sales credit (e.g., pizzas, locro)."""

    inscripcion_id: int
    evento_id: int
    actividad: str
    monto: Decimal
    porcentaje_cubierto: Decimal
    fecha_acreditacion: date
    observaciones: Optional[str] = None
    registrado_por_id: Optional[int] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.actividad = self.actividad.strip()
        self.monto = PositiveMoneyAmount(self.monto).amount
        self.porcentaje_cubierto = MoneyAmount(self.porcentaje_cubierto).amount


@dataclass
class OfferingFundEntity:
    """Domain entity representing an incoming deposit into an event's offering pool."""

    evento_id: int
    origen: str
    monto_total: Decimal
    fecha_ingreso: date
    observaciones: Optional[str] = None
    registrado_por_id: Optional[int] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.origen = self.origen.strip()
        self.monto_total = PositiveMoneyAmount(self.monto_total).amount


@dataclass
class OfferingAssignmentEntity:
    """Domain entity representing a subsidy/scholarship assigned from offerings."""

    evento_id: int
    inscripcion_id: int
    monto: Decimal
    motivo: str
    fecha_asignacion: date
    offering_fund_id: Optional[int] = None
    asignado_por_id: Optional[int] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.motivo = self.motivo.strip()
        self.monto = PositiveMoneyAmount(self.monto).amount


@dataclass
class FinancialMovementEntity:
    """Unified ledger entry inside an individual account statement."""

    tipo: TipoMovimientoFinanciero
    movimiento_id: int
    fecha: date
    monto: Decimal
    descripcion: str
    metodo_pago: Optional[MetodoPago] = None
    comprobante: Optional[str] = None
    porcentaje_cubierto: Optional[Decimal] = None
    created_at: Optional[datetime] = None


@dataclass
class AccountStatementEntity:
    """Detailed individual account statement (Cuenta Corriente)."""

    inscripcion_id: int
    evento_id: int
    persona_id: int
    persona_nombre: str
    persona_dni: str
    rol_evento: RolEvento
    tarifa_asignada: Decimal
    tarifa_override_motivo: Optional[str]
    total_pagos_directos: Decimal
    total_credito_ventas: Decimal
    total_subsidio_ofrendas: Decimal
    total_acreditado: Decimal
    saldo_faltante: Decimal
    porcentaje_cubierto: Decimal
    estado_pago: EstadoPago
    movimientos: List[FinancialMovementEntity] = field(default_factory=list)


@dataclass
class ExpenseTransactionEntity:
    """Domain entity for an operational Camp Expense (Egreso)."""

    event_id: int
    amount: Decimal
    concept: str
    category: ExpenseCategory
    payment_method: MetodoPago
    date: date
    receipt_url: Optional[str] = None
    created_by_id: Optional[int] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None

    def __post_init__(self) -> None:
        self.concept = self.concept.strip()
        self.amount = PositiveMoneyAmount(self.amount).amount


@dataclass
class EventFinancialSummaryEntity:
    """Consolidated managerial financial dashboard for an Event."""

    evento_id: int
    evento_nombre: str
    costo_base: Decimal
    total_inscriptos: int
    presupuesto_total_evento: Decimal
    total_efectivo: Decimal
    total_transferencias: Decimal
    total_pagos_directos: Decimal
    total_ventas_autogestion: Decimal
    total_ofrendas_pozo: Decimal
    total_ofrendas_asignadas: Decimal
    total_ofrendas_sin_asignar: Decimal
    total_recaudado_imputado: Decimal
    saldo_pendiente_global: Decimal
    porcentaje_ejecucion_presupuesto: Decimal
    distribucion_estados: Dict[str, int] = field(default_factory=dict)
    total_ingresos: Decimal = Decimal("0.00")
    total_egresos: Decimal = Decimal("0.00")
    balance_neto_caja: Decimal = Decimal("0.00")
    egresos_efectivo: Decimal = Decimal("0.00")
    egresos_transferencia: Decimal = Decimal("0.00")
    egresos_por_categoria: Dict[str, Decimal] = field(default_factory=dict)


@dataclass
class GroupAssignmentEntity:
    """Domain entity for a participant assignment to a multidimensional subgroup."""

    evento_id: int
    inscripcion_id: int
    tipo_grupo: TipoGrupo
    nombre_grupo: str
    color: Optional[str] = None
    es_capitan: bool = False
    cupo_maximo: Optional[int] = None
    sexo_permitido: Optional[Sexo] = None
    profe_responsable_id: Optional[int] = None
    notas: Optional[str] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


@dataclass
class GroupMemberEntity:
    """Projection of a participant belonging to a subgroup."""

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


@dataclass
class SubgroupSummaryEntity:
    """Consolidated view of a formed subgroup with gender balance and captains."""

    tipo_grupo: TipoGrupo
    nombre_grupo: str
    total_integrantes: int
    cantidad_masculino: int
    cantidad_femenino: int
    cantidad_otro: int
    color: Optional[str] = None
    cupo_maximo: Optional[int] = None
    lugares_disponibles: Optional[int] = None
    sexo_permitido: Optional[Sexo] = None
    profe_responsable_id: Optional[int] = None
    capitanes: List[str] = field(default_factory=list)
    integrantes: List[GroupMemberEntity] = field(default_factory=list)


@dataclass
class TransportLogisticsEntity:
    """Domain entity for individual bus transport confirmation (Ida / Vuelta)."""

    inscripcion_id: int
    evento_id: int
    viaja_ida: bool = True
    viaja_vuelta: bool = True
    check_in_ida: bool = False
    check_in_vuelta: bool = False
    observaciones: Optional[str] = None
    id: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


@dataclass
class TransportParticipantEntity:
    """Projection for bus logistics roster export."""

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
    telefono_personal: Optional[str] = None
    observaciones: Optional[str] = None


@dataclass
class InsuranceRosterRowEntity:
    """Single row of the Insurance Roster (Planilla para el Seguro - RF-5.2)."""

    numero_orden: int
    apellido_nombre: str
    dni: str
    fecha_nacimiento: date
    edad: int


@dataclass
class InsuranceRosterEntity:
    """Complete alphabetically sorted Insurance Roster for an Event."""

    evento_id: int
    evento_nombre: str
    fecha_inicio: date
    fecha_fin: date
    total_asegurados: int
    filas: List[InsuranceRosterRowEntity] = field(default_factory=list)
