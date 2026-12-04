from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Optional, Set, Tuple

from app.domain.enums import EstadoPago, RolEvento
from app.domain.value_objects import MoneyAmount

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")
HUNDRED = Decimal("100.00")

# Default preferential tariff factor for Profe when Event.costo_profe is not set (50%).
DEFAULT_PROFE_TARIFF_FACTOR = Decimal("0.50")

# Roles completely exempt from camp fee ($0 ARS) per ERS v1.0.
EXEMPT_TARIFF_ROLES: Set[RolEvento] = {
    RolEvento.COCINA,
    RolEvento.RECREACION,
    RolEvento.PREDICADOR,
    RolEvento.NINO,
}

# Roles receiving the preferential/subsidized staff tariff.
PREFERENTIAL_TARIFF_ROLES: Set[RolEvento] = {
    RolEvento.PROFE,
    RolEvento.TESORERO,
    RolEvento.ENCARGADO_PIEZA,
    RolEvento.ORGANIZADOR,
}


def quantize_money(value: Decimal) -> Decimal:
    return Decimal(str(value)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def calculate_role_tariff(
    rol_evento: RolEvento,
    costo_base: Decimal,
    costo_profe: Optional[Decimal] = None,
) -> Decimal:
    """Compute the assigned camp tariff according to ERS v1.0 role rules.

    - Acampante: 100% of ``costo_base``
    - Profe (and camp staff): ``costo_profe`` if defined, else 50% of ``costo_base``
    - Cocina / Recreacion / Predicador: $0.00 ARS
    """
    base = MoneyAmount(costo_base).amount

    if rol_evento in EXEMPT_TARIFF_ROLES:
        return ZERO

    if rol_evento in PREFERENTIAL_TARIFF_ROLES:
        if costo_profe is not None:
            return MoneyAmount(costo_profe).amount
        return quantize_money(base * DEFAULT_PROFE_TARIFF_FACTOR)

    return base


def classify_payment_status(
    tarifa_asignada: Decimal,
    pagos_directos: Decimal,
    credito_ventas: Decimal,
    subsidio_ofrendas: Decimal,
) -> EstadoPago:
    """Classify an enrollment's payment status according to ERS v1.0.

    Formula:
        total_acreditado = pagos_directos + credito_ventas + subsidio_ofrendas
        saldo_faltante   = tarifa_asignada - total_acreditado

    Rules:
        - COMPLETAMENTE_PAGO: saldo_faltante <= 0
        - PARCIALMENTE_PAGO:  total_acreditado > 0 AND saldo_faltante > 0
        - SIN_SALDO_A_FAVOR:  total_acreditado == 0 (and saldo_faltante > 0)
    """
    tarifa = MoneyAmount(tarifa_asignada).amount
    directos = MoneyAmount(pagos_directos).amount
    ventas = MoneyAmount(credito_ventas).amount
    ofrendas = MoneyAmount(subsidio_ofrendas).amount

    total_acreditado = quantize_money(directos + ventas + ofrendas)
    saldo_faltante = quantize_money(tarifa - total_acreditado)

    if saldo_faltante <= ZERO:
        return EstadoPago.COMPLETAMENTE_PAGO
    if total_acreditado > ZERO:
        return EstadoPago.PARCIALMENTE_PAGO
    return EstadoPago.SIN_SALDO_A_FAVOR


def calculate_account_balance(
    tarifa_asignada: Decimal,
    pagos_directos: Decimal,
    credito_ventas: Decimal,
    subsidio_ofrendas: Decimal,
) -> Tuple[Decimal, Decimal, Decimal, EstadoPago]:
    """Return ``(total_acreditado, saldo_faltante, porcentaje_cubierto, estado_pago)``."""
    tarifa = MoneyAmount(tarifa_asignada).amount
    directos = MoneyAmount(pagos_directos).amount
    ventas = MoneyAmount(credito_ventas).amount
    ofrendas = MoneyAmount(subsidio_ofrendas).amount

    total_acreditado = quantize_money(directos + ventas + ofrendas)
    saldo_faltante = quantize_money(tarifa - total_acreditado)
    estado = classify_payment_status(tarifa, directos, ventas, ofrendas)

    if tarifa == ZERO:
        porcentaje_cubierto = HUNDRED
    else:
        raw_pct = (total_acreditado / tarifa) * HUNDRED
        porcentaje_cubierto = quantize_money(min(raw_pct, HUNDRED))

    return total_acreditado, saldo_faltante, porcentaje_cubierto, estado


def calculate_sales_credit_percentage(
    monto_credito: Decimal,
    costo_referencia_campamento: Decimal,
) -> Decimal:
    """Compute what percentage of the camp cost a fundraising sales credit covers."""
    credito = MoneyAmount(monto_credito).amount
    referencia = MoneyAmount(costo_referencia_campamento).amount

    if referencia == ZERO:
        return HUNDRED if credito > ZERO else ZERO

    return quantize_money((credito / referencia) * HUNDRED)
