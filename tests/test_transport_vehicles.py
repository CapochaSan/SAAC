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
