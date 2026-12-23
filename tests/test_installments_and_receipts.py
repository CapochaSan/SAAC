import pytest
from httpx import AsyncClient


async def _login(client: AsyncClient, username: str, password: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_installment_plans_status_and_payment_receipt_pdf(
    client: AsyncClient,
) -> None:
    admin_headers = await _login(client, "admin_test", "Password123!")

    ev_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Cuotas 2026",
            "anio": 2026,
            "costo_base": "60000.00",
            "costo_profe": "30000.00",
            "fecha_inicio": "2026-07-15",
            "fecha_fin": "2026-07-18",
        },
    )
    assert ev_resp.status_code == 201, ev_resp.text
    event_id = ev_resp.json()["id"]

    enr_resp = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "40111222",
                "nombre_completo": "Juan Pérez",
                "fecha_nacimiento": "2010-04-10",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr_resp.status_code == 201, enr_resp.text
    inscripcion_id = enr_resp.json()["id"]

    # Create 3 installments: Cuota 1 (20k, past), Cuota 2 (20k, future), Cuota 3 (20k, future)
    p1 = await client.post(
        f"/api/v1/events/{event_id}/installment-plans",
        headers=admin_headers,
        json={
            "nombre": "Cuota 1",
            "monto": "20000.00",
            "fecha_vencimiento": "2025-01-10",
            "orden": 1,
        },
    )
    assert p1.status_code == 201, p1.text
    cuota1_id = p1.json()["id"]

    p2 = await client.post(
        f"/api/v1/events/{event_id}/installment-plans",
        headers=admin_headers,
        json={
            "nombre": "Cuota 2",
            "monto": "20000.00",
            "fecha_vencimiento": "2099-02-10",
            "orden": 2,
        },
    )
    assert p2.status_code == 201, p2.text

    p3 = await client.post(
        f"/api/v1/events/{event_id}/installment-plans",
        headers=admin_headers,
        json={
            "nombre": "Cuota 3",
            "monto": "20000.00",
            "fecha_vencimiento": "2025-03-10",
            "orden": 3,
        },
    )
    assert p3.status_code == 201, p3.text

    # Pay 30,000 -> Cuota 1 PAGADA (20k), Cuota 2 PARCIAL (10k), Cuota 3 VENCIDA (0k)
    pay_resp = await client.post(
        "/api/v1/payments",
        headers=admin_headers,
        json={
            "inscripcion_id": inscripcion_id,
            "monto": "30000.00",
            "metodo_pago": "EFECTIVO",
            "fecha_pago": "2026-01-05",
            "cuota_id": cuota1_id,
            "concepto": "Cuota 1 + adelanto",
        },
    )
    assert pay_resp.status_code == 201, pay_resp.text
    payment_id = pay_resp.json()["id"]
    assert pay_resp.json()["cuota_id"] == cuota1_id
    assert pay_resp.json()["concepto"] == "Cuota 1 + adelanto"

    status_resp = await client.get(
        f"/api/v1/inscriptions/{inscripcion_id}/installment-status",
        headers=admin_headers,
    )
    assert status_resp.status_code == 200, status_resp.text
    statuses = status_resp.json()
    assert [s["estado"] for s in statuses] == ["PAGADA", "PARCIAL", "VENCIDA"]

    # Download PDF receipts in A4 and 80mm formats
    rec_a4 = await client.get(
        f"/api/v1/payments/{payment_id}/receipt?format=a4",
        headers=admin_headers,
    )
    assert rec_a4.status_code == 200, rec_a4.text
    assert rec_a4.headers["content-type"].startswith("application/pdf")
    assert rec_a4.content.startswith(b"%PDF")

    rec_80 = await client.get(
        f"/api/v1/payments/{payment_id}/receipt?format=80mm",
        headers=admin_headers,
    )
    assert rec_80.status_code == 200, rec_80.text
    assert rec_80.headers["content-type"].startswith("application/pdf")
    assert rec_80.content.startswith(b"%PDF")

    # Templates, per-camper custom plan, overview & emergency info
    tpl_resp = await client.post(
        f"/api/v1/events/{event_id}/installment-templates",
        headers=admin_headers,
        json={
            "nombre": "Plan 2 Cuotas",
            "es_default": False,
            "cuotas": [
                {
                    "nombre": "Seña",
                    "monto": "30000.00",
                    "fecha_vencimiento": "2026-01-15",
                    "orden": 1,
                },
                {
                    "nombre": "Saldo",
                    "monto": "30000.00",
                    "fecha_vencimiento": "2099-02-15",
                    "orden": 2,
                },
            ],
        },
    )
    assert tpl_resp.status_code == 201, tpl_resp.text
    tpl_id = tpl_resp.json()["id"]

    assign_tpl = await client.put(
        f"/api/v1/inscriptions/{inscripcion_id}/installment-plan",
        headers=admin_headers,
        json={"template_id": tpl_id},
    )
    assert assign_tpl.status_code == 200, assign_tpl.text
    assert assign_tpl.json()["mode"] == "TEMPLATE"
    assert [c["estado"] for c in assign_tpl.json()["cuotas"]] == [
        "PAGADA",
        "PENDIENTE",
    ]

    ov_resp = await client.get(
        f"/api/v1/events/{event_id}/installments-overview",
        headers=admin_headers,
    )
    assert ov_resp.status_code == 200, ov_resp.text
    assert ov_resp.json()["total_al_dia"] == 1

    em_put = await client.put(
        f"/api/v1/events/{event_id}/emergency-info",
        headers=admin_headers,
        json={
            "contactos": [
                {
                    "id": "c-1",
                    "nombre": "Ambulancia 107",
                    "rol": "Ambulancia",
                    "telefono": "107",
                }
            ],
            "hospitales": [
                {
                    "id": "h-1",
                    "nombre": "Hospital Regional",
                    "direccion": "Av. San Martín 100",
                    "observaciones": "Guardia 24hs",
                }
            ],
        },
    )
    assert em_put.status_code == 200, em_put.text
    em_get = await client.get(
        f"/api/v1/events/{event_id}/emergency-info",
        headers=admin_headers,
    )
    assert em_get.status_code == 200, em_get.text
    assert len(em_get.json()["contactos"]) == 1
    assert len(em_get.json()["hospitales"]) == 1
