from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from app.core.exceptions import DomainValidationError


@dataclass(frozen=True)
class DNI:
    """Value object representing a normalized national identity document (DNI)."""

    value: str

    def __post_init__(self) -> None:
        normalized = re.sub(r"[\s.\-]", "", self.value or "").strip()
        if not normalized.isdigit() or not (7 <= len(normalized) <= 9):
            raise DomainValidationError(
                "El DNI debe contener únicamente entre 7 y 9 dígitos numéricos."
            )
        object.__setattr__(self, "value", normalized)

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True)
class DateRange:
    """Value object ensuring an event's start date does not exceed its end date."""

    fecha_inicio: date
    fecha_fin: date

    def __post_init__(self) -> None:
        if self.fecha_fin < self.fecha_inicio:
            raise DomainValidationError(
                "La fecha de fin no puede ser anterior a la fecha de inicio."
            )

    @property
    def duration_days(self) -> int:
        return (self.fecha_fin - self.fecha_inicio).days + 1


@dataclass(frozen=True)
class MoneyAmount:
    """Value object representing a non-negative monetary amount with 2 decimal places."""

    amount: Decimal

    def __post_init__(self) -> None:
        try:
            dec = Decimal(str(self.amount)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
        except (InvalidOperation, ValueError) as exc:
            raise DomainValidationError("Monto inválido.") from exc

        if dec < Decimal("0.00"):
            raise DomainValidationError("El monto no puede ser negativo.")
        object.__setattr__(self, "amount", dec)


@dataclass(frozen=True)
class PositiveMoneyAmount:
    """Value object representing a strictly positive (> 0) monetary amount."""

    amount: Decimal

    def __post_init__(self) -> None:
        validated = MoneyAmount(self.amount).amount
        if validated <= Decimal("0.00"):
            raise DomainValidationError("El monto debe ser mayor a cero.")
        object.__setattr__(self, "amount", validated)
