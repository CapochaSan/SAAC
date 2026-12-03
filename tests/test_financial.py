from datetime import date
from decimal import Decimal

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.core.exceptions import DomainValidationError
from app.domain.enums import EstadoPago, MetodoPago, RolEvento
from app.domain.financial_rules import (
    calculate_account_balance,
    calculate_role_tariff,
    calculate_sales_credit_percentage,
    classify_payment_status,
)
from app.domain.value_objects import PositiveMoneyAmount
from app.schemas.enrollment import EnrollmentCreate
from app.schemas.financial import (
    OfferingAssignCreate,
    PaymentCreate,
    SalesCreditCreate,
    TariffOverrideRequest,
)


# ---------------------------------------------------------------------------
# Unit Tests: ERS v1.0 Financial Engine Rules & Validations
# ---------------------------------------------------------------------------


def test_role_tariff_rules() -> None:
    costo_base = Decimal("100000.00")

    # Acampante pays 100%
    assert calculate_role_tariff(RolEvento.ACAMPANTE, costo_base) == Decimal(
        "100000.00"
    )

    # Profe defaults to 50% when costo_profe is omitted
    assert calculate_role_tariff(RolEvento.PROFE, costo_base) == Decimal(
        "50000.00"
    )

    # Profe uses explicit preferential tariff when configured on the event
    assert calculate_role_tariff(
        RolEvento.PROFE, costo_base, costo_profe=Decimal("35000.00")
    ) == Decimal("35000.00")

    # Cocina, Recreacion and Predicador pay $0 ARS
    assert calculate_role_tariff(RolEvento.COCINA, costo_base) == Decimal("0.00")
    assert calculate_role_tariff(RolEvento.RECREACION, costo_base) == Decimal(
        "0.00"
    )
    assert calculate_role_tariff(RolEvento.PREDICADOR, costo_base) == Decimal(
        "0.00"
    )


def test_account_balance_formula_and_three_status_categories() -> None:
    tarifa = Decimal("100000.00")

    # 1. SIN_SALDO_A_FAVOR: total acreditado == 0 y saldo faltante > 0
    total_acr, saldo, pct, status = calculate_account_balance(
        tarifa_asignada=tarifa,
        pagos_directos=Decimal("0.00"),
        credito_ventas=Decimal("0.00"),
        subsidio_ofrendas=Decimal("0.00"),
    )
    assert total_acr == Decimal("0.00")
    assert saldo == Decimal("100000.00")
    assert pct == Decimal("0.00")
    assert status == EstadoPago.SIN_SALDO_A_FAVOR

    # 2. PARCIALMENTE_PAGO: combinación de pago + venta + ofrenda con saldo > 0
    total_acr, saldo, pct, status = calculate_account_balance(
        tarifa_asignada=tarifa,
        pagos_directos=Decimal("30000.00"),
        credito_ventas=Decimal("25000.00"),
        subsidio_ofrendas=Decimal("15000.00"),
    )
    assert total_acr == Decimal("70000.00")
    assert saldo == Decimal("30000.00")
    assert pct == Decimal("70.00")
    assert status == EstadoPago.PARCIALMENTE_PAGO

    # 3. COMPLETAMENTE_PAGO: saldo faltante == 0
    total_acr, saldo, pct, status = calculate_account_balance(
        tarifa_asignada=tarifa,
        pagos_directos=Decimal("40000.00"),
        credito_ventas=Decimal("25000.00"),
        subsidio_ofrendas=Decimal("35000.00"),
    )
    assert total_acr == Decimal("100000.00")
    assert saldo == Decimal("0.00")
    assert pct == Decimal("100.00")
    assert status == EstadoPago.COMPLETAMENTE_PAGO

    # 4. COMPLETAMENTE_PAGO también cuando hay saldo a favor (saldo faltante < 0)
    total_acr, saldo, pct, status = calculate_account_balance(
        tarifa_asignada=tarifa,
        pagos_directos=Decimal("60000.00"),
        credito_ventas=Decimal("50000.00"),
        subsidio_ofrendas=Decimal("0.00"),
    )
    assert total_acr == Decimal("110000.00")
    assert saldo == Decimal("-10000.00")
    assert pct == Decimal("100.00")
    assert status == EstadoPago.COMPLETAMENTE_PAGO

    # 5. COMPLETAMENTE_PAGO cuando la tarifa es $0 (Cocina / Recreación / Predicador)
    assert (
        classify_payment_status(
            tarifa_asignada=Decimal("0.00"),
            pagos_directos=Decimal("0.00"),
            credito_ventas=Decimal("0.00"),
            subsidio_ofrendas=Decimal("0.00"),
        )
        == EstadoPago.COMPLETAMENTE_PAGO
    )


def test_sales_credit_percentage_calculation() -> None:
    assert calculate_sales_credit_percentage(
        Decimal("25000.00"), Decimal("100000.00")
    ) == Decimal("25.00")
    assert calculate_sales_credit_percentage(
        Decimal("12500.00"), Decimal("50000.00")
    ) == Decimal("25.00")
    assert calculate_sales_credit_percentage(
        Decimal("33333.33"), Decimal("100000.00")
    ) == Decimal("33.33")


def test_reject_negative_or_zero_amounts_and_require_override_reason() -> None:
    with pytest.raises(DomainValidationError):
        PositiveMoneyAmount(Decimal("-100.00"))

    with pytest.raises(DomainValidationError):
        PositiveMoneyAmount(Decimal("0.00"))

    with pytest.raises(ValidationError):
        PaymentCreate(
            inscripcion_id=1,
            monto=Decimal("-500.00"),
            metodo_pago=MetodoPago.EFECTIVO,
            fecha_pago=date(2026, 7, 1),
        )

    with pytest.raises(ValidationError):
        SalesCreditCreate(
            inscripcion_id=1,
            actividad="Venta de Pizzas",
            monto=Decimal("0.00"),
        )

    with pytest.raises(ValidationError):
        OfferingAssignCreate(
            inscripcion_id=1,
            monto=Decimal("-10.00"),
            motivo="Beca parcial",
        )

    # Tariff override requires mandatory non-blank motivo
    with pytest.raises(ValidationError):
        TariffOverrideRequest(nueva_tarifa=Decimal("20000.00"), motivo="   ")

    with pytest.raises(ValidationError):
        EnrollmentCreate(
            evento_id=1,
            persona_id=1,
            tarifa_asignada=Decimal("25000.00"),
            tarifa_override_motivo=None,
        )


# ---------------------------------------------------------------------------
# Integration Tests: End-to-End Financial API & Consolidated Event Balance
# ---------------------------------------------------------------------------


async def _login(client: AsyncClient, username: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


@pytest.mark.asyncio
async def test_financial_module_end_to_end_and_consolidated_summary(
    client: AsyncClient,
) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    cocina_token = await _login(client, "cocina_test", "Password123!")

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    cocina_headers = {"Authorization": f"Bearer {cocina_token}"}

    # 1. Create event with base tariff $100,000 and preferential Profe tariff $40,000
    ev_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campamento Financiero",
            "año": 2026,
            "costo_base": "100000.00",
            "costo_profe": "40000.00",
            "fecha_inicio": "2026-07-10",
            "fecha_fin": "2026-07-15",
            "activo": True,
        },
    )
    assert ev_resp.status_code == 201
    event_id = ev_resp.json()["id"]

    # 2. Enroll 4 participants covering all tariff tiers
    # 2a. Camper A -> $100,000 (SIN_SALDO_A_FAVOR initially)
    enr_a = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "47100001",
                "nombre_completo": "Acampante Completo",
                "fecha_nacimiento": "2011-01-10",
                "sexo": "F",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr_a.status_code == 201
    assert Decimal(enr_a.json()["tarifa_asignada"]) == Decimal("100000.00")
    assert enr_a.json()["estado_pago"] == "SIN_SALDO_A_FAVOR"
    insc_a_id = enr_a.json()["id"]

    # 2b. Camper B -> $100,000
    enr_b = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "47100002",
                "nombre_completo": "Acampante Parcial",
                "fecha_nacimiento": "2011-02-15",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr_b.status_code == 201
    insc_b_id = enr_b.json()["id"]

    # 2c. Profe C -> $40,000 preferential tariff
    enr_c = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "35100003",
                "nombre_completo": "Profe Bonificado",
                "fecha_nacimiento": "1995-05-20",
                "sexo": "M",
            },
            "rol_evento": "Profe",
        },
    )
    assert enr_c.status_code == 201
    assert Decimal(enr_c.json()["tarifa_asignada"]) == Decimal("40000.00")
    assert enr_c.json()["estado_pago"] == "SIN_SALDO_A_FAVOR"
    insc_c_id = enr_c.json()["id"]

    # 2d. Cocina D -> $0 ARS -> automatically COMPLETAMENTE_PAGO
    enr_d = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "30100004",
                "nombre_completo": "Staff Cocina",
                "fecha_nacimiento": "1988-09-01",
                "sexo": "F",
            },
            "rol_evento": "Cocina",
        },
    )
    assert enr_d.status_code == 201
    assert Decimal(enr_d.json()["tarifa_asignada"]) == Decimal("0.00")
    assert enr_d.json()["estado_pago"] == "COMPLETAMENTE_PAGO"

    # 3. Deposit $50,000 into the event's offering pool
    fund_resp = await client.post(
        "/api/v1/offerings/funds",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "origen": "Ofrenda Iglesia Central",
            "monto_total": "50000.00",
            "fecha_ingreso": "2026-06-01",
        },
    )
    assert fund_resp.status_code == 201
    fund_id = fund_resp.json()["id"]

    # 4. Camper A receives: $40,000 Efectivo + $25,000 Pizzas (25%) + $35,000 Ofrenda
    pay_a = await client.post(
        "/api/v1/payments",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_a_id,
            "monto": "40000.00",
            "metodo_pago": "EFECTIVO",
            "fecha_pago": "2026-06-05",
            "comprobante": "REC-001",
        },
    )
    assert pay_a.status_code == 201

    sale_a = await client.post(
        "/api/v1/sales-credits",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_a_id,
            "actividad": "Venta de Pizzas",
            "monto": "25000.00",
            "fecha_acreditacion": "2026-06-10",
        },
    )
    assert sale_a.status_code == 201
    assert Decimal(sale_a.json()["porcentaje_cubierto"]) == Decimal("25.00")

    off_a = await client.post(
        "/api/v1/offerings/assign",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_a_id,
            "offering_fund_id": fund_id,
            "monto": "35000.00",
            "motivo": "Beca parcial por hermanos",
            "fecha_asignacion": "2026-06-12",
        },
    )
    assert off_a.status_code == 201

    # Attempt to oversubscribe the remaining $15,000 offering pool -> 400
    oversub = await client.post(
        "/api/v1/offerings/assign",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_b_id,
            "monto": "20000.00",
            "motivo": "Excede el pozo disponible",
        },
    )
    assert oversub.status_code == 400

    # 5. Camper B pays $30,000 via Transferencia -> PARCIALMENTE_PAGO
    pay_b = await client.post(
        "/api/v1/payments",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_b_id,
            "monto": "30000.00",
            "metodo_pago": "TRANSFERENCIA",
            "fecha_pago": "2026-06-14",
            "comprobante": "TRF-88421",
        },
    )
    assert pay_b.status_code == 201

    # 6. Audited manual tariff override for Profe C ($40,000 -> $20,000)
    override_c = await client.patch(
        f"/api/v1/inscriptions/{insc_c_id}/tariff",
        headers=admin_headers,
        json={
            "nueva_tarifa": "20000.00",
            "motivo": "Bonificación adicional aprobada por coordinación",
        },
    )
    assert override_c.status_code == 200
    assert Decimal(override_c.json()["tarifa_asignada"]) == Decimal("20000.00")
    assert override_c.json()["estado_pago"] == "SIN_SALDO_A_FAVOR"

    # 7. Check individual statements (Camper A & Camper B)
    stmt_a = await client.get(
        f"/api/v1/inscriptions/{insc_a_id}/statement",
        headers=admin_headers,
    )
    assert stmt_a.status_code == 200
    data_a = stmt_a.json()
    assert Decimal(data_a["total_pagos_directos"]) == Decimal("40000.00")
    assert Decimal(data_a["total_credito_ventas"]) == Decimal("25000.00")
    assert Decimal(data_a["total_subsidio_ofrendas"]) == Decimal("35000.00")
    assert Decimal(data_a["saldo_faltante"]) == Decimal("0.00")
    assert data_a["estado_pago"] == "COMPLETAMENTE_PAGO"
    assert len(data_a["movimientos"]) == 3

    stmt_b = await client.get(
        f"/api/v1/inscriptions/{insc_b_id}/statement",
        headers=admin_headers,
    )
    assert stmt_b.status_code == 200
    data_b = stmt_b.json()
    assert Decimal(data_b["saldo_faltante"]) == Decimal("70000.00")
    assert data_b["estado_pago"] == "PARCIALMENTE_PAGO"

    # 8. RBAC: Cocina role cannot view financial summary or create payments
    assert (
        await client.get(
            f"/api/v1/events/{event_id}/financial-summary",
            headers=cocina_headers,
        )
    ).status_code == 403

    # 9. Verify consolidated event financial summary
    summary_resp = await client.get(
        f"/api/v1/events/{event_id}/financial-summary",
        headers=admin_headers,
    )
    assert summary_resp.status_code == 200
    summary = summary_resp.json()

    # Budget = 100k (A) + 100k (B) + 20k (C overridden) + 0 (D) = 220,000.00
    assert summary["total_inscriptos"] == 4
    assert Decimal(summary["presupuesto_total_evento"]) == Decimal("220000.00")
    assert Decimal(summary["total_efectivo"]) == Decimal("40000.00")
    assert Decimal(summary["total_transferencias"]) == Decimal("30000.00")
    assert Decimal(summary["total_pagos_directos"]) == Decimal("70000.00")
    assert Decimal(summary["total_ventas_autogestion"]) == Decimal("25000.00")
    assert Decimal(summary["total_ofrendas_pozo"]) == Decimal("50000.00")
    assert Decimal(summary["total_ofrendas_asignadas"]) == Decimal("35000.00")
    assert Decimal(summary["total_ofrendas_sin_asignar"]) == Decimal("15000.00")
    assert Decimal(summary["total_recaudado_imputado"]) == Decimal("130000.00")
    assert Decimal(summary["saldo_pendiente_global"]) == Decimal("90000.00")
    # 130,000 / 220,000 * 100 = 59.09%
    assert Decimal(summary["porcentaje_ejecucion_presupuesto"]) == Decimal(
        "59.09"
    )
    assert summary["distribucion_estados"]["COMPLETAMENTE_PAGO"] == 2
    assert summary["distribucion_estados"]["PARCIALMENTE_PAGO"] == 1
    assert summary["distribucion_estados"]["SIN_SALDO_A_FAVOR"] == 1
