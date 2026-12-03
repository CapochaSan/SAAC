from __future__ import annotations

from enum import Enum


class RoleName(str, Enum):
    """System-wide RBAC roles supported by SAAC (multi-role capable)."""

    ADMIN = "Admin"
    TESORERO = "Tesorero"
    COCINA = "Cocina"
    PROFE = "Profe"
    ENCARGADO_PIEZA = "EncargadoPieza"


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
    TESORERO = "Tesorero"
    ENCARGADO_PIEZA = "EncargadoPieza"
    ORGANIZADOR = "Organizador"


class EstadoPago(str, Enum):
    """Payment status of an enrollment."""

    PENDIENTE = "Pendiente"
    PARCIAL = "Parcial"
    PAGADO = "Pagado"
    BECADO = "Becado"
    CANCELADO = "Cancelado"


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
