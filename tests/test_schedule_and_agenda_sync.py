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
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_schedule_categories_activities_overlap_and_pdf(
    client: AsyncClient,
) -> None:
    headers = await _login_admin(client)

    ev_res = await client.post(
        "/api/v1/events",
        headers=headers,
        json={
            "nombre": "Campa Cronograma Test",
            "anio": 2026,
            "costo_base": "100000",
            "fecha_inicio": "2026-12-05",
            "fecha_fin": "2026-12-08",
            "hora_inicio": "09:00",
            "hora_fin": "18:00",
        },
    )
    assert ev_res.status_code in (200, 201)
    event_id = ev_res.json()["id"]
    assert ev_res.json()["hora_inicio"] == "09:00"
    assert ev_res.json()["hora_fin"] == "18:00"

    # 1. Auto-seed de categorías
    cat_res = await client.get(
        f"/api/v1/events/{event_id}/schedule/categories",
        headers=headers,
    )
    assert cat_res.status_code == 200
    cats = cat_res.json()
    assert len(cats) == 6
    cat_names = {c["nombre"] for c in cats}
    assert "Reunión General" in cat_names
    assert "Devocional" in cat_names

    # 2. CRUD de categoría personalizada
    new_cat_res = await client.post(
        f"/api/v1/events/{event_id}/schedule/categories",
        headers=headers,
        json={"nombre": "Talleres", "color": "#7C3AED", "icono": "Compass", "orden": 7},
    )
    assert new_cat_res.status_code == 201
    new_cat_id = new_cat_res.json()["id"]

    upd_cat_res = await client.patch(
        f"/api/v1/events/{event_id}/schedule/categories/{new_cat_id}",
        headers=headers,
        json={"nombre": "Talleres Prácticos"},
    )
    assert upd_cat_res.status_code == 200
    assert upd_cat_res.json()["nombre"] == "Talleres Prácticos"

    # 3. Validación hora_fin > hora_inicio
    bad_act = await client.post(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
        json={
            "categoria_id": new_cat_id,
            "titulo": "Actividad Inválida",
            "fecha": "2026-12-05",
            "hora_inicio": "15:00",
            "hora_fin": "14:00",
        },
    )
    assert bad_act.status_code == 422

    # 3b. Validación estricta de días del campamento (422)
    out_of_range = await client.post(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
        json={
            "categoria_id": new_cat_id,
            "titulo": "Fuera de rango",
            "fecha": "2026-12-10",
            "hora_inicio": "10:00",
            "hora_fin": "11:00",
        },
    )
    assert out_of_range.status_code == 422
    assert "días del campamento" in out_of_range.json()["detail"]

    # 3c. Persistencia de hitos del día (máximo 4)
    hitos_res = await client.patch(
        f"/api/v1/events/{event_id}/schedule/settings",
        headers=headers,
        json={"cronograma_hitos_por_dia": {"2026-12-05": ["Flame", "Music"]}},
    )
    assert hitos_res.status_code == 200
    assert hitos_res.json()["cronograma_hitos_por_dia"] == {
        "2026-12-05": ["Flame", "Music"]
    }

    # 4. Alta de actividad 1 (10:00 - 12:00)
    a1_res = await client.post(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
        json={
            "categoria_id": new_cat_id,
            "titulo": "Taller de Música",
            "fecha": "2026-12-05",
            "hora_inicio": "10:00",
            "hora_fin": "12:00",
            "ubicacion": "Salón A",
            "responsable": "Lucas",
        },
    )
    assert a1_res.status_code == 201

    # 5. Desactivar solapamiento -> debe responder 409 Conflict
    cfg_off = await client.patch(
        f"/api/v1/events/{event_id}/schedule/settings",
        headers=headers,
        json={"permitir_solapamiento_cronograma": False},
    )
    assert cfg_off.status_code == 200
    assert cfg_off.json()["permitir_solapamiento_cronograma"] is False

    conflict_res = await client.post(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
        json={
            "categoria_id": cats[0]["id"],
            "titulo": "Torneo de Fútbol",
            "fecha": "2026-12-05",
            "hora_inicio": "11:00",
            "hora_fin": "13:00",
        },
    )
    assert conflict_res.status_code == 409
    assert "Taller de Música" in conflict_res.json()["detail"]

    # 6. Volver a habilitar solapamiento -> ahora sí se permite
    cfg_on = await client.patch(
        f"/api/v1/events/{event_id}/schedule/settings",
        headers=headers,
        json={"permitir_solapamiento_cronograma": True},
    )
    assert cfg_on.status_code == 200

    a2_res = await client.post(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
        json={
            "categoria_id": cats[0]["id"],
            "titulo": "Torneo de Fútbol",
            "fecha": "2026-12-05",
            "hora_inicio": "11:00",
            "hora_fin": "13:00",
        },
    )
    assert a2_res.status_code == 201
    a2_id = a2_res.json()["id"]

    # 7. Listado completo + PDF
    list_res = await client.get(
        f"/api/v1/events/{event_id}/schedule/activities",
        headers=headers,
    )
    assert list_res.status_code == 200
    assert len(list_res.json()["activities"]) == 2

    pdf_res = await client.get(
        f"/api/v1/events/{event_id}/schedule/pdf",
        headers=headers,
    )
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert pdf_res.content[:4] == b"%PDF"

    # 8. Borrado de actividad y categoría
    del_act = await client.delete(
        f"/api/v1/events/{event_id}/schedule/activities/{a2_id}",
        headers=headers,
    )
    assert del_act.status_code == 204
    del_cat = await client.delete(
        f"/api/v1/events/{event_id}/schedule/categories/{new_cat_id}",
        headers=headers,
    )
    assert del_cat.status_code == 204


@pytest.mark.asyncio
async def test_sync_event_agenda_to_sami_sends_payload_and_saves_id(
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
            "nombre": "Campa Agenda Sync",
            "anio": 2026,
            "costo_base": "120000",
            "ubicacion": "Predio El Bosque",
            "fecha_inicio": "2026-12-05",
            "fecha_fin": "2026-12-08",
            "hora_inicio": "08:30",
            "hora_fin": "19:00",
        },
    )
    assert ev_res.status_code in (200, 201)
    event_id = ev_res.json()["id"]

    mock_resp = httpx.Response(
        200,
        json={"samiAgendaEventId": "reu-sami-99", "syncedAt": "2026-12-26T16:00:00Z"},
        request=httpx.Request("POST", "https://sami.test/api/v1/integracion/saac/agenda-sync"),
    )
    post_mock = AsyncMock(return_value=mock_resp)

    with patch("httpx.AsyncClient.post", new=post_mock):
        upd = await client.put(
            f"/api/v1/events/{event_id}",
            headers=headers,
            json={"sincronizar_agenda_sami": True},
        )

    assert upd.status_code == 200
    assert upd.json()["sami_agenda_event_id"] == "reu-sami-99"
    assert upd.json()["sincronizar_agenda_sami"] is True
    assert post_mock.called
    sent_json = post_mock.call_args.kwargs["json"]
    assert sent_json["saacEventId"] == str(event_id)
    assert sent_json["horaInicio"] == "08:30"
    assert sent_json["horaFin"] == "19:00"
    assert sent_json["ubicacion"] == "Predio El Bosque"
