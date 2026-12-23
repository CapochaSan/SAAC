import datetime as dt
from datetime import date, datetime
from decimal import Decimal
from typing import Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.enums import (
    EstadoPago,
    ExpenseCategory,
    MetodoPago,
    RolEvento,
    TipoMovimientoFinanciero,
)


class PaymentCreate(BaseModel):
    """DTO for recording a direct payment (Efectivo / Transferencia)."""

    inscripcion_id: int = Field(..., gt=0)
    monto: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        decimal_places=2,
        description="Monto del pago directo en ARS (debe ser mayor a 0).",
    )
    metodo_pago: MetodoPago
    fecha_pago: date = Field(default_factory=date.today)
    comprobante: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Número de recibo, referencia bancaria o comprobante.",
    )
    observaciones: Optional[str] = Field(default=None, max_length=1000)
    cuota_id: Optional[int] = Field(default=None, gt=0)
    concepto: Optional[str] = Field(default=None, max_length=120)


class PaymentResponse(BaseModel):
    """Serialized representation of a recorded direct payment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    inscripcion_id: int
    evento_id: int
    monto: Decimal
    metodo_pago: MetodoPago
    fecha_pago: date
    comprobante: Optional[str] = None
    observaciones: Optional[str] = None
    cuota_id: Optional[int] = None
    concepto: Optional[str] = None
    registrado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None


class InstallmentPlanCreate(BaseModel):
    nombre: str = Field(..., min_length=2, max_length=100)
    monto: Decimal = Field(..., gt=Decimal("0.00"), decimal_places=2)
    fecha_vencimiento: date
    orden: int = Field(default=1, ge=1, le=50)


class InstallmentPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    nombre: str
    monto: Decimal
    fecha_vencimiento: date
    orden: int


class InstallmentStatusItemResponse(BaseModel):
    id: int
    nombre: str
    monto: Decimal
    fecha_vencimiento: date
    orden: int
    pagado: Decimal
    pendiente: Decimal
    estado: str  # PAGADA | PARCIAL | PENDIENTE | VENCIDA


class InstallmentTemplateCreate(BaseModel):
    nombre: str = Field(..., min_length=2, max_length=100)
    descripcion: Optional[str] = Field(default=None, max_length=255)
    es_default: bool = False
    cuotas: List[InstallmentPlanCreate] = Field(default_factory=list, max_length=24)


class InstallmentTemplateResponse(BaseModel):
    id: int
    evento_id: int
    nombre: str
    descripcion: Optional[str] = None
    es_default: bool = False
    cuotas: List[InstallmentPlanResponse] = Field(default_factory=list)


class InscriptionInstallmentAssignRequest(BaseModel):
    template_id: Optional[int] = Field(default=None, gt=0)
    custom_cuotas: Optional[List[InstallmentPlanCreate]] = Field(
        default=None, max_length=24
    )


class InscriptionInstallmentPlanResponse(BaseModel):
    inscripcion_id: int
    mode: str  # CUSTOM | TEMPLATE | DEFAULT | NONE
    template_id: Optional[int] = None
    template_nombre: Optional[str] = None
    cuotas: List[InstallmentStatusItemResponse] = Field(default_factory=list)


class EventInstallmentsOverviewResponse(BaseModel):
    total_al_dia: int
    total_con_vencidas: int
    total_con_parciales: int
    total_sin_plan: int


class SalesCreditCreate(BaseModel):
    """DTO for crediting self-financing fundraising sales (e.g., pizzas, locro)."""

    inscripcion_id: int = Field(..., gt=0)
    actividad: str = Field(
        ...,
        min_length=2,
        max_length=150,
        description="Actividad de autogestión (ej. Venta de Pizzas, Locro).",
    )
    monto: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        decimal_places=2,
        description="Monto acreditado al participante en ARS (debe ser mayor a 0).",
    )
    fecha_acreditacion: date = Field(default_factory=date.today)
    observaciones: Optional[str] = Field(default=None, max_length=1000)


class SalesCreditResponse(BaseModel):
    """Serialized representation of a self-financing sales credit."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    inscripcion_id: int
    evento_id: int
    actividad: str
    monto: Decimal
    porcentaje_cubierto: Decimal
    fecha_acreditacion: date
    observaciones: Optional[str] = None
    registrado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None


class OfferingFundCreate(BaseModel):
    """DTO for registering incoming offerings into an event's offering pool."""

    evento_id: int = Field(..., gt=0)
    origen: str = Field(
        ...,
        min_length=2,
        max_length=150,
        description="Origen de la ofrenda/donación (ej. Ofrenda Iglesia Central).",
    )
    monto_total: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        decimal_places=2,
        description="Monto ingresado al pozo de ofrendas en ARS (debe ser mayor a 0).",
    )
    fecha_ingreso: date = Field(default_factory=date.today)
    observaciones: Optional[str] = Field(default=None, max_length=1000)


class OfferingFundResponse(BaseModel):
    """Serialized representation of an offering pool deposit."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    origen: str
    monto_total: Decimal
    fecha_ingreso: date
    observaciones: Optional[str] = None
    registrado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None


class OfferingAssignCreate(BaseModel):
    """DTO for assigning scholarship funds from the event's offering pool to a participant."""

    inscripcion_id: int = Field(..., gt=0)
    monto: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        decimal_places=2,
        description="Monto del subsidio/beca a asignar (debe ser mayor a 0).",
    )
    motivo: str = Field(
        ...,
        min_length=3,
        max_length=255,
        description="Motivo de asignación de la beca/subsidio.",
    )
    fecha_asignacion: date = Field(default_factory=date.today)
    offering_fund_id: Optional[int] = Field(
        default=None,
        gt=0,
        description="ID opcional de un ingreso específico del pozo de ofrendas.",
    )

    @field_validator("motivo")
    @classmethod
    def validate_motivo_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("El motivo debe tener al menos 3 caracteres.")
        return cleaned


class OfferingAssignmentResponse(BaseModel):
    """Serialized representation of an offering subsidy assignment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evento_id: int
    inscripcion_id: int
    offering_fund_id: Optional[int] = None
    monto: Decimal
    motivo: str
    fecha_asignacion: date
    asignado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None


class TariffOverrideRequest(BaseModel):
    """DTO for audited manual tariff override on an inscription."""

    nueva_tarifa: Decimal = Field(
        ...,
        ge=Decimal("0.00"),
        decimal_places=2,
        description="Nueva tarifa asignada en ARS (no puede ser negativa).",
    )
    motivo: str = Field(
        ...,
        min_length=5,
        max_length=500,
        description="Motivo obligatorio para auditar la sobreescritura manual de tarifa.",
    )

    @field_validator("motivo")
    @classmethod
    def validate_motivo_required(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError(
                "El motivo de sobreescritura manual es obligatorio (mínimo 5 caracteres)."
            )
        return cleaned


class TariffOverrideResponse(BaseModel):
    """Result of an audited manual tariff override."""

    inscripcion_id: int
    tarifa_asignada: Decimal
    tarifa_override_motivo: str
    tarifa_override_por_id: Optional[int] = None
    tarifa_override_at: Optional[datetime] = None
    estado_pago: EstadoPago


class FinancialMovementResponse(BaseModel):
    """Single chronological ledger entry inside an account statement."""

    model_config = ConfigDict(from_attributes=True)

    tipo: TipoMovimientoFinanciero
    movimiento_id: int
    fecha: date
    monto: Decimal
    descripcion: str
    metodo_pago: Optional[MetodoPago] = None
    comprobante: Optional[str] = None
    porcentaje_cubierto: Optional[Decimal] = None
    created_at: Optional[datetime] = None


class AccountStatementResponse(BaseModel):
    """Detailed individual account statement (Cuenta Corriente)."""

    model_config = ConfigDict(from_attributes=True)

    inscripcion_id: int
    evento_id: int
    persona_id: int
    persona_nombre: str
    persona_dni: str
    rol_evento: RolEvento
    tarifa_asignada: Decimal
    tarifa_override_motivo: Optional[str] = None
    total_pagos_directos: Decimal
    total_credito_ventas: Decimal
    total_subsidio_ofrendas: Decimal
    total_acreditado: Decimal
    saldo_faltante: Decimal
    porcentaje_cubierto: Decimal
    estado_pago: EstadoPago
    movimientos: List[FinancialMovementResponse] = Field(default_factory=list)


class EventFinancialSummaryResponse(BaseModel):
    """Consolidated managerial financial summary for a Camp / Event."""

    model_config = ConfigDict(from_attributes=True)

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
    distribucion_estados: Dict[str, int] = Field(default_factory=dict)
    # Phase 8: Net Cash Flow & Expenses
    total_ingresos: Decimal = Decimal("0.00")
    total_egresos: Decimal = Decimal("0.00")
    balance_neto_caja: Decimal = Decimal("0.00")
    egresos_efectivo: Decimal = Decimal("0.00")
    egresos_transferencia: Decimal = Decimal("0.00")
    egresos_por_categoria: Dict[str, Decimal] = Field(default_factory=dict)


class ExpenseCreate(BaseModel):
    """DTO for registering an operational Camp Expense (Egreso)."""

    amount: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        decimal_places=2,
        description="Monto del egreso en ARS (debe ser mayor a 0).",
    )
    concept: str = Field(
        ...,
        min_length=2,
        max_length=255,
        description="Concepto o descripción del gasto operativo.",
    )
    category: ExpenseCategory = ExpenseCategory.OTROS
    payment_method: MetodoPago = MetodoPago.EFECTIVO
    date: dt.date = Field(default_factory=dt.date.today)
    receipt_url: Optional[str] = Field(
        default=None,
        max_length=500,
        description="URL o referencia opcional del comprobante/factura.",
    )

    @field_validator("concept")
    @classmethod
    def validate_concept_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("El concepto debe tener al menos 2 caracteres.")
        return cleaned


class ExpenseResponse(BaseModel):
    """Serialized representation of an operational Camp Expense."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    amount: Decimal
    concept: str
    category: ExpenseCategory
    payment_method: MetodoPago
    date: dt.date
    receipt_url: Optional[str] = None
    created_by_id: Optional[int] = None
    created_at: Optional[datetime] = None


class ExpenseListResponse(BaseModel):
    """Filtered list of expenses for an Event with totals and category breakdown."""

    evento_id: int
    total_count: int
    total_egresos: Decimal
    desglose_por_categoria: Dict[str, Decimal] = Field(default_factory=dict)
    items: List[ExpenseResponse] = Field(default_factory=list)


class PendingBalanceItemResponse(BaseModel):
    """Participant with unpaid camp balance (PARCIALMENTE_PAGO or SIN_SALDO_A_FAVOR)."""

    inscripcion_id: int
    persona_id: int
    nombre_completo: str
    dni: str
    rol_evento: RolEvento
    estado_pago: EstadoPago
    tarifa_asignada: Decimal
    total_pagos_directos: Decimal
    total_credito_ventas: Decimal
    total_subsidio_ofrendas: Decimal
    total_acreditado: Decimal
    saldo_faltante: Decimal
    porcentaje_cubierto: Decimal


class PendingBalancesResponse(BaseModel):
    """Actionable pending accounts receivable report for an Event."""

    evento_id: int
    total_pendientes: int
    total_deuda_acumulada: Decimal
    items: List[PendingBalanceItemResponse] = Field(default_factory=list)
