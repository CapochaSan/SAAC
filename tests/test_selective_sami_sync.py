from __future__ import annotations

from unittest.mock import patch

import httpx
import pytest
from httpx import AsyncClient

from app.core.config import settings


async def _login_admin(client: AsyncClient) -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/login",
        json={"username": "admin@saac.org", "password": "Password123!"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def _create_event(client: AsyncClient, headers: dict[str, str], name: str) -> int:
    ev_res = await client.post(
        "/api/v1/events",
        headers=headers,
        json={
            "nombre": name,
            "anio": 2026,
            "costo_base": "100000",
            "fecha_inicio": "2026-12-05",
            "fecha_fin": "2026-12-08",
        },
    )
    assert ev_res.status_code in (200, 201)
    return ev_res.json()["id"]


@pytest.mark.asyncio
async def test_emergency_phone_never_overwrites_personal_phone_in_sami(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Caso Tapia Ana Luisa: sin telefono_personal + con tutor_telefono='3572683346'
    vs SAMI telefono='+5493572541892' y allowOverwrite=True -> NO conflicto ni reemplazo de telefono personal.
    """
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "eco-key-123")
    headers = await _login_admin(client)
    event_id = await _create_event(client, headers, "Campa Tapia Fix")

    per_res = await client.post(
        "/api/v1/persons/",
        headers=headers,
        json={
            "dni": "48111222",
            "apellido": "Tapia",
            "nombre": "Ana Luisa",
            "fecha_nacimiento": "2010-05-10",
            "sexo": "F",
            "tutor_nombre": "Tutor Tapia",
            "tutor_telefono": "3572683346.0",
        },
    )
    assert per_res.status_code in (200, 201)
    person_id = per_res.json()["id"]
    assert per_res.json()["tutor_telefono"] == "3572683346"
    assert per_res.json()["telefono_personal"] is None

    enr_res = await client.post(
        "/api/v1/enrollments/",
        headers=headers,
        json={"evento_id": event_id, "persona_id": person_id, "rol_evento": "Acampante"},
    )
    assert enr_res.status_code in (200, 201)

    sami_get_resp = httpx.Response(
        200,
        json={
            "items": [
                {
                    "samiPersonaId": "sami-tapia-1",
                    "dni": "48111222",
                    "nombreCompleto": "Tapia Ana Luisa",
                    "fechaNacimiento": "2010-05-10",
                    "sexo": "F",
                    "telefono": "+5493572541892",
                    "telefonoEmergencia": "+5493572000000",
                    "tutorNombre": "Tutor Tapia",
                }
            ]
        },
        request=httpx.Request("GET", "https://sami.test/api/v1/integracion/saac/personas"),
    )

    orig_get = httpx.AsyncClient.get

    async def fake_get(self, url, *args, **kwargs):
        if "sami.test" in str(url):
            return sami_get_resp
        return await orig_get(self, url, *args, **kwargs)

    with patch("httpx.AsyncClient.get", new=fake_get):
        preview_res = await client.get(
            f"/api/v1/events/{event_id}/sami-visitantes-preview",
            headers=headers,
        )

    assert preview_res.status_code == 200
    item = preview_res.json()["items"][0]
    assert item["telefono"] is None
    assert item["telefonoEmergencia"] == "3572683346"
    conflict_fields = {c["field"] for c in item["conflicts"]}
    assert "telefono" not in conflict_fields
    assert "telefonoEmergencia" in conflict_fields

    captured_post_json = {}
    orig_post = httpx.AsyncClient.post
    sami_post_resp = httpx.Response(
        200,
        json={"creadosComoVisitante": 0, "yaExistianPorDni": 0, "vinculados": 1, "omitidos": 0, "detalle": []},
        request=httpx.Request("POST", "https://sami.test/api/v1/integracion/saac/visitantes"),
    )

    async def fake_post(self, url, *args, **kwargs):
        if "sami.test" in str(url):
            captured_post_json.update(kwargs.get("json") or {})
            return sami_post_resp
        return await orig_post(self, url, *args, **kwargs)

    with patch("httpx.AsyncClient.post", new=fake_post):
        sync_res = await client.post(
            f"/api/v1/events/{event_id}/sync-visitantes-to-sami",
            headers=headers,
            json={
                "personIds": [person_id],
                "fieldsToSync": ["telefono", "telefonoEmergencia"],
                "allowOverwrite": True,
            },
        )

    assert sync_res.status_code == 200
    sent_person = captured_post_json["personas"][0]
    assert "telefono" not in sent_person
    assert sent_person["telefonoEmergencia"] == "3572683346"


@pytest.mark.asyncio
async def test_personal_phone_equivalence_and_explicit_overwrite(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Equivalent personal phone yields 0 conflicts; distinct personal phone sends only personal."""
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "eco-key-123")
    headers = await _login_admin(client)
    event_id = await _create_event(client, headers, "Campa Personal Phone")

    per_eq = await client.post(
        "/api/v1/persons/",
        headers=headers,
        json={
            "dni": "40111222",
            "apellido": "Pérez",
            "nombre": "Juan",
            "fecha_nacimiento": "2008-05-10",
            "sexo": "M",
            "direccion": "Calle Nueva 456",
            "tutor_nombre": "María Gómez",
            "telefono_personal": "3572541892",
            "tutor_telefono": "3572683346",
        },
    )
    assert per_eq.status_code in (200, 201)
    p_eq_id = per_eq.json()["id"]

    per_diff = await client.post(
        "/api/v1/persons/",
        headers=headers,
        json={
            "dni": "40222333",
            "apellido": "Gómez",
            "nombre": "Sofía",
            "fecha_nacimiento": "2008-06-12",
            "sexo": "F",
            "telefono_personal": "3572999888",
            "tutor_telefono": "3572683346",
        },
    )
    assert per_diff.status_code in (200, 201)
    p_diff_id = per_diff.json()["id"]

    for pid in (p_eq_id, p_diff_id):
        await client.post(
            "/api/v1/enrollments/",
            headers=headers,
            json={"evento_id": event_id, "persona_id": pid, "rol_evento": "Acampante"},
        )

    sami_get_resp = httpx.Response(
        200,
        json={
            "items": [
                {
                    "samiPersonaId": "sami-p-eq",
                    "dni": "40111222",
                    "nombreCompleto": "Pérez Juan",
                    "fechaNacimiento": "2008-05-10",
                    "sexo": "M",
                    "telefono": "+5493572541892",
                    "telefonoEmergencia": "+5493572683346",
                    "domicilio": "Calle Vieja 123",
                    "tutorNombre": "María Gómez",
                },
                {
                    "samiPersonaId": "sami-p-diff",
                    "dni": "40222333",
                    "nombreCompleto": "Gómez Sofía",
                    "fechaNacimiento": "2008-06-12",
                    "sexo": "F",
                    "telefono": "+5493572111111",
                    "telefonoEmergencia": "+5493572000000",
                },
            ]
        },
        request=httpx.Request("GET", "https://sami.test/api/v1/integracion/saac/personas"),
    )

    orig_get = httpx.AsyncClient.get

    async def fake_get(self, url, *args, **kwargs):
        if "sami.test" in str(url):
            return sami_get_resp
        return await orig_get(self, url, *args, **kwargs)

    with patch("httpx.AsyncClient.get", new=fake_get):
        preview_res = await client.get(
            f"/api/v1/events/{event_id}/sami-visitantes-preview",
            headers=headers,
        )

    assert preview_res.status_code == 200
    by_dni = {it["dni"]: it for it in preview_res.json()["items"]}

    eq_conflicts = {c["field"] for c in by_dni["40111222"]["conflicts"]}
    assert "domicilio" in eq_conflicts
    assert "telefono" not in eq_conflicts
    assert "telefonoEmergencia" not in eq_conflicts

    diff_conflicts = {c["field"]: c["saacValue"] for c in by_dni["40222333"]["conflicts"]}
    assert diff_conflicts["telefono"] == "3572999888"
    assert diff_conflicts["telefonoEmergencia"] == "3572683346"
