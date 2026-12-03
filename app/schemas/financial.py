from datetime import date, datetime
from decimal import Decimal
from typing import Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.enums import (
    EstadoPago,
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
    registrado_por_id: Optional[int] = None
    created_at: Optional[datetime] = None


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
