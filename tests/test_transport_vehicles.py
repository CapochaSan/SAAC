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
async def test_multi_vehicle_transport_crud_capacity_and_uniqueness(
    client: AsyncClient,
) -> None:
    admin_headers = await _login(client, "admin_test", "Password123!")

    # 1. Create event & 2 campers
    ev_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Transporte Test",
            "anio": 2026,
            "costo_base": "45000.00",
            "fecha_inicio": "2026-10-10",
            "fecha_fin": "2026-10-12",
        },
    )
    assert ev_resp.status_code == 201
    event_id = ev_resp.json()["id"]

    enr1 = (
        await client.post(
            "/api/v1/enrollments/",
            headers=admin_headers,
            json={
                "evento_id": event_id,
                "persona": {
                    "dni": "40111222",
                    "nombre_completo": "Pasajero Uno",
                    "fecha_nacimiento": "2010-05-01",
                    "sexo": "M",
                },
                "rol_evento": "Acampante",
            },
        )
    ).json()["id"]

    enr2 = (
        await client.post(
            "/api/v1/enrollments/",
            headers=admin_headers,
            json={
                "evento_id": event_id,
                "persona": {
                    "dni": "40333444",
                    "nombre_completo": "Pasajero Dos",
                    "fecha_nacimiento": "2010-06-01",
                    "sexo": "F",
                },
                "rol_evento": "Acampante",
            },
        )
    ).json()["id"]

    # 2. Create 2 vehicles (capacidad 1 on Auto, capacidad 45 on Colectivo)
    v1_resp = await client.post(
        f"/api/v1/events/{event_id}/transports",
        headers=admin_headers,
        json={
            "nombre": "Cronos Santi",
            "tipo": "AUTO",
            "capacidad_asientos": 1,
            "tramo": "AMBOS",
        },
    )
    assert v1_resp.status_code == 201, v1_resp.text
    v1_id = v1_resp.json()["id"]

    v2_resp = await client.post(
        f"/api/v1/events/{event_id}/transports",
        headers=admin_headers,
        json={
            "nombre": "Colectivo 1 - Chevallier",
            "tipo": "COLECTIVO",
            "capacidad_asientos": 45,
            "tramo": "AMBOS",
        },
    )
    assert v2_resp.status_code == 201, v2_resp.text
    v2_id = v2_resp.json()["id"]

    # 3. Assign enr1 to v1 (IDA) -> 200
    a1 = await client.post(
        f"/api/v1/events/{event_id}/transports/{v1_id}/passengers",
        headers=admin_headers,
        json={"inscripcion_id": enr1, "tramo": "IDA"},
    )
    assert a1.status_code == 200
    assert a1.json()["ocupados_ida"] == 1

    # 4. Capacity full on v1 (IDA) -> 400
    a2_full = await client.post(
        f"/api/v1/events/{event_id}/transports/{v1_id}/passengers",
        headers=admin_headers,
        json={"inscripcion_id": enr2, "tramo": "IDA"},
    )
    assert a2_full.status_code == 400

    # 5. Assign enr1 to v2 (IDA) without mover=True -> 409 conflict
    a1_dup = await client.post(
        f"/api/v1/events/{event_id}/transports/{v2_id}/passengers",
        headers=admin_headers,
        json={"inscripcion_id": enr1, "tramo": "IDA", "mover": False},
    )
    assert a1_dup.status_code == 409

    # 6. Move enr1 to v2 (IDA) with mover=True -> 200 & toggle check-in
    a1_move = await client.post(
        f"/api/v1/events/{event_id}/transports/{v2_id}/passengers",
        headers=admin_headers,
        json={"inscripcion_id": enr1, "tramo": "IDA", "mover": True},
    )
    assert a1_move.status_code == 200
    assert a1_move.json()["ocupados_ida"] == 1

    checkin = await client.patch(
        f"/api/v1/events/{event_id}/transports/{v2_id}/passengers/{enr1}",
        headers=admin_headers,
        json={"tramo": "IDA", "subio": True},
    )
    assert checkin.status_code == 200
    assert checkin.json()["pasajeros"][0]["subio"] is True


@pytest.mark.asyncio
async def test_bootstrap_historical_bus_to_colectivo_principal(
    client: AsyncClient,
) -> None:
    admin_headers = await _login(client, "admin_test", "Password123!")

    ev_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Historico Bus",
            "anio": 2026,
            "costo_base": "45000.00",
            "fecha_inicio": "2026-11-10",
            "fecha_fin": "2026-11-12",
        },
    )
    assert ev_resp.status_code == 201
    event_id = ev_resp.json()["id"]

    enr_resp = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "41555666",
                "nombre_completo": "Histórico Bus",
                "fecha_nacimiento": "2010-08-12",
                "sexo": "F",
            },
            "rol_evento": "Acampante",
            "va_colectivo_ida": True,
            "va_colectivo_vuelta": False,
        },
    )
    assert enr_resp.status_code == 201
    enr_id = enr_resp.json()["id"]

    # Mark check_in_ida=True in legacy TransportLogisticsModel
    put_legacy = await client.put(
        f"/api/v1/inscriptions/{enr_id}/transport",
        headers=admin_headers,
        json={"viaja_ida": True, "viaja_vuelta": False, "check_in_ida": True},
    )
    assert put_legacy.status_code == 200

    # Calling GET /transports automatically bootstraps Colectivo Principal
    list_resp = await client.get(
        f"/api/v1/events/{event_id}/transports",
        headers=admin_headers,
    )
    assert list_resp.status_code == 200, list_resp.text
    vehicles = list_resp.json()
    assert len(vehicles) == 1
    assert vehicles[0]["nombre"] == "Colectivo Principal"
    assert vehicles[0]["tipo"] == "COLECTIVO"
    assert vehicles[0]["tramo"] == "AMBOS"
    assert vehicles[0]["capacidad_asientos"] == 45
    assert vehicles[0]["ocupados_ida"] == 1
    assert vehicles[0]["ocupados_vuelta"] == 0
    assert vehicles[0]["pasajeros"][0]["inscripcion_id"] == enr_id
    assert vehicles[0]["pasajeros"][0]["subio"] is True

    # Idempotent: calling again does not create a second vehicle
    list_resp_2 = await client.get(
        f"/api/v1/events/{event_id}/transports",
        headers=admin_headers,
    )
    assert list_resp_2.status_code == 200
    assert len(list_resp_2.json()) == 1

    vehicle_id = vehicles[0]["id"]
    patch_resp = await client.patch(
        f"/api/v1/events/{event_id}/transports/{vehicle_id}",
        headers=admin_headers,
        json={
            "responsable_nombre": "Santi Responsable",
            "responsable_telefono": "3515551234",
        },
    )
    assert patch_resp.status_code == 200, patch_resp.text
    assert patch_resp.json()["responsable_nombre"] == "Santi Responsable"
    assert patch_resp.json()["responsable_telefono"] == "3515551234"

    pdf_resp = await client.get(
        f"/api/v1/events/{event_id}/reports/export",
        headers=admin_headers,
        params={
            "report_type": "transport",
            "format": "pdf",
            "vehicle_ids": str(vehicle_id),
            "tramo": "IDA",
        },
    )
    assert pdf_resp.status_code == 200, pdf_resp.text
    assert pdf_resp.content.startswith(b"%PDF")

    xlsx_resp = await client.get(
        f"/api/v1/events/{event_id}/reports/export",
        headers=admin_headers,
        params={
            "report_type": "transport",
            "format": "xlsx",
            "vehicle_ids": str(vehicle_id),
        },
    )
    assert xlsx_resp.status_code == 200, xlsx_resp.text
