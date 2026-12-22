import pytest
from httpx import AsyncClient

from app.core.config import settings


async def _login(client: AsyncClient, username: str, password: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_export_sami_candidates_auth_and_payload(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "test-ecosistema-secret")
    admin_headers = await _login(client, "admin_test", "Password123!")
    cocina_headers = await _login(client, "cocina_test", "Password123!")

    # 1. Create an event as Admin
    event_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa ADOS RDV 2026",
            "anio": 2026,
            "costo_base": "50000.00",
            "fecha_inicio": "2026-10-10",
            "fecha_fin": "2026-10-12",
        },
    )
    assert event_resp.status_code == 201, event_resp.text
    event_id = event_resp.json()["id"]

    # 2. Enroll a person with dotted DNI
    enroll_resp = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "51.451.244",
                "nombre_completo": "Aguirre Fatala, Bianca Martina",
                "fecha_nacimiento": "2011-08-20",
                "sexo": "F",
                "tutor_nombre": "Madre/Padre",
                "tutor_telefono": "3572987654",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enroll_resp.status_code == 201, enroll_resp.text

    url = f"/api/v1/events/{event_id}/export-sami-candidates"

    # 3. Unauthenticated -> 401
    unauth = await client.get(url)
    assert unauth.status_code == 401

    # 4. Non-Admin (Cocina) -> 403
    forbidden = await client.get(url, headers=cocina_headers)
    assert forbidden.status_code == 403

    # 5. Invalid X-Ecosistema-Key -> 401
    bad_key = await client.get(url, headers={"X-Ecosistema-Key": "wrong-key"})
    assert bad_key.status_code == 401

    # 6. Valid X-Ecosistema-Key -> 200
    by_key = await client.get(
        url, headers={"X-Ecosistema-Key": "test-ecosistema-secret"}
    )
    assert by_key.status_code == 200, by_key.text
    data = by_key.json()
    assert data["eventId"] == str(event_id)
    assert data["eventName"] == "Campa ADOS RDV 2026"
    assert len(data["personas"]) == 1
    assert data["personas"][0]["dni"] == "51451244"
    assert data["personas"][0]["nombreCompleto"] == "Aguirre Fatala, Bianca Martina"
    assert data["personas"][0]["fechaNacimiento"] == "2011-08-20"
    assert data["personas"][0]["sexo"] == "F"
    assert data["personas"][0]["tutorNombre"] == "Madre/Padre"
    assert data["personas"][0]["tutorTelefono"] == "3572987654"

    # 7. Valid Admin JWT -> 200
    by_admin = await client.get(url, headers=admin_headers)
    assert by_admin.status_code == 200
    assert by_admin.json() == data
