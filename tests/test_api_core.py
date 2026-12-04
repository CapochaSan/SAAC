import pytest
from httpx import AsyncClient


async def _login(client: AsyncClient, username: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    return body["access_token"]


@pytest.mark.asyncio
async def test_full_phase1_workflow(client: AsyncClient) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    cocina_token = await _login(client, "cocina_test", "Password123!")

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    cocina_headers = {"Authorization": f"Bearer {cocina_token}"}

    # 1. RBAC: Cocina cannot create global system users
    forbidden = await client.post(
        "/api/v1/auth/users",
        headers=cocina_headers,
        json={
            "username": "forbidden_usr",
            "email": "forbidden@saac.org",
            "nombre_completo": "Usuario Prohibido",
            "password": "Password123!",
            "roles": ["Profe"],
        },
    )
    assert forbidden.status_code == 403

    # 2. Admin creates an Event
    event_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campamento Invierno",
            "año": 2026,
            "costo_base": "75000.00",
            "fecha_inicio": "2026-07-10",
            "fecha_fin": "2026-07-15",
            "activo": True,
        },
    )
    assert event_resp.status_code == 201
    event_data = event_resp.json()
    event_id = event_data["id"]
    assert event_data["año"] == 2026

    # 3. Multitenancy: Cocina cannot see the event until invited
    events_before = await client.get("/api/v1/events/", headers=cocina_headers)
    assert events_before.status_code == 200
    assert len(events_before.json()) == 0

    inv_resp = await client.post(
        f"/api/v1/events/{event_id}/invitations",
        headers=admin_headers,
        json={"email": "cocina@saac.org", "rol": "Cocina"},
    )
    assert inv_resp.status_code == 201

    events_list = await client.get("/api/v1/events/", headers=cocina_headers)
    assert events_list.status_code == 200
    assert len(events_list.json()) == 1

    # 4. Admin enrolls a camper with inline persona data
    enroll_1 = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "47.123.456",
                "nombre_completo": "Martina Gómez",
                "fecha_nacimiento": "2011-03-20",
                "sexo": "F",
                "direccion": "Av. Siempreviva 742",
                "tutor_nombre": "Carlos Gómez",
                "tutor_telefono": "+54 9 11 5555-1234",
            },
            "rol_evento": "Acampante",
            "estado_pago": "Pagado",
            "va_colectivo_ida": True,
            "va_colectivo_vuelta": True,
            "obra_social": "OSDE 210",
            "grupo_sanguineo": "O+",
            "alergias_condiciones": "Alergia al polen",
            "restriccion_alimentaria": "Celíaca (sin TACC)",
        },
    )
    assert enroll_1.status_code == 201
    persona_1_id = enroll_1.json()["persona_id"]

    # 5. Duplicate enrollment for same event + person returns 409
    dup = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona_id": persona_1_id,
        },
    )
    assert dup.status_code == 409

    # 6. Admin enrolls a second person without dietary restriction
    enroll_2 = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "48999888",
                "nombre_completo": "Mateo Silva",
                "fecha_nacimiento": "2010-11-05",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
            "estado_pago": "Pendiente",
            "va_colectivo_ida": True,
            "va_colectivo_vuelta": False,
        },
    )
    assert enroll_2.status_code == 201

    # 7. Cocina filters enrollments by dietary restriction
    diet_resp = await client.get(
        f"/api/v1/enrollments/event/{event_id}",
        headers=cocina_headers,
        params={"con_restriccion_alimentaria": True},
    )
    assert diet_resp.status_code == 200
    diet_data = diet_resp.json()
    assert diet_data["total"] == 1
    assert diet_data["items"][0]["persona"]["nombre_completo"] == "Martina Gómez"

    # 8. Filter by payment status & search
    pending_resp = await client.get(
        f"/api/v1/enrollments/event/{event_id}",
        headers=admin_headers,
        params={"estado_pago": "Pendiente", "search": "Mateo"},
    )
    assert pending_resp.status_code == 200
    assert pending_resp.json()["total"] == 1
