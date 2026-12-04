from datetime import date
from decimal import Decimal

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.domain.enums import EventStatus, ExpenseCategory, MetodoPago
from app.schemas.event import EventStatusUpdate, EventUpdate
from app.schemas.financial import ExpenseCreate


# ---------------------------------------------------------------------------
# Synchronous unit tests (runnable via pytest --noconftest)
# ---------------------------------------------------------------------------


def test_expense_create_validates_positive_amount_and_concept() -> None:
    exp = ExpenseCreate(
        amount=Decimal("45000.50"),
        concept="  Seña alquiler colectivo  ",
        category=ExpenseCategory.TRANSPORTE,
        payment_method=MetodoPago.TRANSFERENCIA,
        date=date(2026, 2, 10),
    )
    assert exp.amount == Decimal("45000.50")
    assert exp.concept == "Seña alquiler colectivo"
    assert exp.category == ExpenseCategory.TRANSPORTE

    with pytest.raises(ValidationError):
        ExpenseCreate(amount=Decimal("0.00"), concept="Gasto cero")

    with pytest.raises(ValidationError):
        ExpenseCreate(amount=Decimal("100.00"), concept=" ")


def test_event_update_and_status_schemas() -> None:
    upd = EventUpdate(
        nombre="Campa Editado",
        ubicacion="Córdoba",
        fecha_inicio=date(2026, 7, 10),
        fecha_fin=date(2026, 7, 15),
    )
    assert upd.nombre == "Campa Editado"

    with pytest.raises(ValidationError):
        EventUpdate(
            fecha_inicio=date(2026, 7, 15),
            fecha_fin=date(2026, 7, 10),
        )

    st = EventStatusUpdate(status=EventStatus.ARCHIVED)
    assert st.status == EventStatus.ARCHIVED


# ---------------------------------------------------------------------------
# Full async API integration test (Phase 8)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_phase8_expenses_net_cash_and_event_lifecycle(
    client: AsyncClient,
) -> None:
    login_admin = await client.post(
        "/api/v1/auth/login",
        json={"username": "admin_test", "password": "Password123!"},
    )
    assert login_admin.status_code == 200
    headers = {"Authorization": f"Bearer {login_admin.json()['access_token']}"}

    # 1. Create event
    ev_resp = await client.post(
        "/api/v1/events",
        headers=headers,
        json={
            "nombre": "Campa Fase 8",
            "ubicacion": "Predio Norte",
            "costo_base": "100000.00",
            "fecha_inicio": "2026-08-10",
            "fecha_fin": "2026-08-13",
        },
    )
    assert ev_resp.status_code == 201
    event_id = ev_resp.json()["id"]
    assert ev_resp.json()["status"] == "ACTIVE"

    # 2. Enroll camper & record direct payment ($100.000)
    enr = await client.post(
        "/api/v1/enrollments/",
        headers=headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "48555666",
                "nombre_completo": "Camila Torres",
                "fecha_nacimiento": "2010-03-12",
                "sexo": "F",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr.status_code == 201
    insc_id = enr.json()["id"]

    pay = await client.post(
        "/api/v1/payments",
        headers=headers,
        json={
            "inscripcion_id": insc_id,
            "monto": "100000.00",
            "metodo_pago": "EFECTIVO",
            "fecha_pago": "2026-08-01",
        },
    )
    assert pay.status_code == 201

    # 3. Record two expenses ($30.000 TRANSPORTE + $15.000 ALIMENTACION = $45.000)
    exp1 = await client.post(
        f"/api/v1/events/{event_id}/expenses",
        headers=headers,
        json={
            "amount": "30000.00",
            "concept": "Seña colectivo",
            "category": "TRANSPORTE",
            "payment_method": "TRANSFERENCIA",
            "date": "2026-08-02",
        },
    )
    assert exp1.status_code == 201

    exp2 = await client.post(
        f"/api/v1/events/{event_id}/expenses",
        headers=headers,
        json={
            "amount": "15000.00",
            "concept": "Compra verduras",
            "category": "ALIMENTACION",
            "payment_method": "EFECTIVO",
            "date": "2026-08-03",
        },
    )
    assert exp2.status_code == 201

    # 4. List expenses filtered by category
    exp_list = await client.get(
        f"/api/v1/events/{event_id}/expenses",
        headers=headers,
        params={"category": "TRANSPORTE"},
    )
    assert exp_list.status_code == 200
    assert exp_list.json()["total_count"] == 1
    assert Decimal(str(exp_list.json()["total_egresos"])) == Decimal("30000.00")

    # 5. Financial summary reflects Total Ingresos, Total Egresos & Balance Neto ($55.000)
    summary = await client.get(
        f"/api/v1/events/{event_id}/financial-summary",
        headers=headers,
    )
    assert summary.status_code == 200
    s_body = summary.json()
    assert Decimal(str(s_body["total_ingresos"])) == Decimal("100000.00")
    assert Decimal(str(s_body["total_egresos"])) == Decimal("45000.00")
    assert Decimal(str(s_body["balance_neto_caja"])) == Decimal("55000.00")

    # 6. Edit event details, archive it, then delete it safely
    upd = await client.put(
        f"/api/v1/events/{event_id}",
        headers=headers,
        json={"nombre": "Campa Fase 8 Editado", "ubicacion": "Predio Sur"},
    )
    assert upd.status_code == 200
    assert upd.json()["nombre"] == "Campa Fase 8 Editado"

    arch = await client.patch(
        f"/api/v1/events/{event_id}/status",
        headers=headers,
        json={"status": "ARCHIVED"},
    )
    assert arch.status_code == 200
    assert arch.json()["status"] == "ARCHIVED"
    assert arch.json()["activo"] is False

    active_only = await client.get(
        "/api/v1/events", headers=headers, params={"status": "ACTIVE"}
    )
    assert all(e["id"] != event_id for e in active_only.json())

    deleted = await client.delete(f"/api/v1/events/{event_id}", headers=headers)
    assert deleted.status_code == 204
