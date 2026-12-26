from __future__ import annotations

from unittest.mock import AsyncMock, patch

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


@pytest.mark.asyncio
async def test_sami_preview_conflicts_and_selective_sync_forwarding(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "eco-key-123")

    headers = await _login_admin(client)

    ev_res = await client.post(
        "/api/v1/events",
        headers=headers,
        json={
            "nombre": "Campa Selective Sync",
            "anio": 2026,
            "costo_base": "100000",
            "fecha_inicio": "2026-12-05",
            "fecha_fin": "2026-12-08",
        },
    )
    assert ev_res.status_code in (200, 201)
    event_id = ev_res.json()["id"]

    per_res = await client.post(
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
            "tutor_telefono": "3514595252.0",
        },
    )
    assert per_res.status_code in (200, 201)
    person_id = per_res.json()["id"]
    assert per_res.json()["tutor_telefono"] == "3514595252"

    enr_res = await client.post(
        "/api/v1/enrollments/",
        headers=headers,
        json={
            "evento_id": event_id,
            "persona_id": person_id,
            "rol_evento": "Acampante",
        },
    )
    assert enr_res.status_code in (200, 201)

    sami_get_resp = httpx.Response(
        200,
        json={
            "items": [
                {
                    "samiPersonaId": "sami-p-1",
                    "dni": "40111222",
                    "nombreCompleto": "Pérez Juan",
                    "fechaNacimiento": "2008-05-10",
                    "sexo": "M",
                    # Equivalent phone in E.164 format: MUST NOT trigger conflict
                    "telefono": "+5493514595252",
                    "telefonoEmergencia": "+5493514595252",
                    # Different domicilio: MUST trigger conflict
                    "domicilio": "Calle Vieja 123",
                    "tutorNombre": "María Gómez",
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
    preview_items = preview_res.json()["items"]
    assert len(preview_items) == 1
    item = preview_items[0]
    assert item["estadoSami"] == "YA_EXISTE"
    assert item["samiCurrentData"]["telefono"] == "+5493514595252"
    conflict_fields = {c["field"] for c in item["conflicts"]}
    assert "domicilio" in conflict_fields
    assert "telefono" not in conflict_fields
    assert "telefonoEmergencia" not in conflict_fields

    sami_post_resp = httpx.Response(
        200,
        json={
            "creadosComoVisitante": 0,
            "yaExistianPorDni": 0,
            "vinculados": 1,
            "omitidos": 0,
            "detalle": [
                {"dni": "40111222", "accion": "VINCULADO", "samiPersonaId": "sami-p-1"}
            ],
        },
        request=httpx.Request("POST", "https://sami.test/api/v1/integracion/saac/visitantes"),
    )
    orig_post = httpx.AsyncClient.post
    captured_post_json = {}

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
                "fieldsToSync": ["domicilio", "telefono"],
                "allowOverwrite": True,
            },
        )

    assert sync_res.status_code == 200
    assert sync_res.json()["vinculados"] == 1
    assert captured_post_json["fieldsToSync"] == ["domicilio", "telefono"]
    assert captured_post_json["allowOverwrite"] is True
    assert captured_post_json["personas"][0]["telefono"] == "3514595252"
