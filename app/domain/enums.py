from __future__ import annotations

from enum import Enum


class RoleName(str, Enum):
    """System-wide RBAC roles supported by SAAC (multi-role capable)."""

    ADMIN = "Admin"
    TESORERO = "Tesorero"
    COCINA = "Cocina"
    PROFE = "Profe"
    ENCARGADO_PIEZA = "EncargadoPieza"
    MEDICO = "Medico"


class Sexo(str, Enum):
    """Gender/sex values for a person."""

    MASCULINO = "M"
    FEMENINO = "F"
    OTRO = "O"


class RolEvento(str, Enum):
    """Role a person plays within a specific camp/event."""

    ACAMPANTE = "Acampante"
    PROFE = "Profe"
    COCINA = "Cocina"
    RECREACION = "Recreacion"
    PREDICADOR = "Predicador"
    TESORERO = "Tesorero"
    ENCARGADO_PIEZA = "EncargadoPieza"
    ORGANIZADOR = "Organizador"


class EstadoInscripcion(str, Enum):
    """Operational lifecycle status of an enrollment."""

    PENDIENTE = "Pendiente"
    INSCRIPCION_COMPLETADA = "Inscripción Completada"
    CANCELADA = "Cancelada"


class EstadoPago(str, Enum):
    """Payment status of an enrollment (ERS v1.0 financial engine + Phase 1 compatibility)."""

    # ERS v1.0 canonical financial classification states
    COMPLETAMENTE_PAGO = "COMPLETAMENTE_PAGO"
    PARCIALMENTE_PAGO = "PARCIALMENTE_PAGO"
    SIN_SALDO_A_FAVOR = "SIN_SALDO_A_FAVOR"

    # Legacy Phase 1 statuses kept for backward compatibility
    PENDIENTE = "Pendiente"
    PARCIAL = "Parcial"
    PAGADO = "Pagado"
    BECADO = "Becado"
    CANCELADO = "Cancelado"


class MetodoPago(str, Enum):
    """Payment method for direct collections."""

    EFECTIVO = "EFECTIVO"
    TRANSFERENCIA = "TRANSFERENCIA"


class TipoMovimientoFinanciero(str, Enum):
    """Ledger movement category inside an individual account statement."""

    PAGO_DIRECTO = "PAGO_DIRECTO"
    CREDITO_VENTA = "CREDITO_VENTA"
    SUBSIDIO_OFRENDA = "SUBSIDIO_OFRENDA"


class GrupoSanguineo(str, Enum):
    """Blood group options for medical records."""

    A_POS = "A+"
    A_NEG = "A-"
    B_POS = "B+"
    B_NEG = "B-"
    AB_POS = "AB+"
    AB_NEG = "AB-"
    O_POS = "O+"
    O_NEG = "O-"
    DESCONOCIDO = "Desconocido"
