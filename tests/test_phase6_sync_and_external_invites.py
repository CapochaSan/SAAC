from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.domain.name_utils import (
    compose_full_name,
    resolve_person_names,
    split_spanish_full_name,
)


# ---------------------------------------------------------------------------
# Pure unit tests: Spanish compound-surname splitting heuristic
# ---------------------------------------------------------------------------


def test_split_spanish_full_name_heuristics() -> None:
    assert split_spanish_full_name("Acosta Máximo Enrique") == (
        "Acosta",
        "Máximo Enrique",
    )
    assert split_spanish_full_name("de la Horra Sabrina") == (
        "de la Horra",
        "Sabrina",
    )
    assert split_spanish_full_name("Del Valle Juan") == ("Del Valle", "Juan")
    assert split_spanish_full_name("San Martín José") == ("San Martín", "José")
    assert split_spanish_full_name("Aguirre Fatala, Bianca Martina") == (
        "Aguirre Fatala",
        "Bianca Martina",
    )
    assert split_spanish_full_name("Unico") == ("Unico", "")
    assert split_spanish_full_name("   ") == ("", "")


def test_compose_and_resolve_person_names() -> None:
    assert compose_full_name("de la Horra", "Sabrina") == "de la Horra Sabrina"
    assert resolve_person_names(None, "Acosta", "Máximo Enrique") == (
        "Acosta",
        "Máximo Enrique",
        "Acosta Máximo Enrique",
    )
    assert resolve_person_names("Aguirre Fatala, Bianca Martina", None, None) == (
        "Aguirre Fatala",
        "Bianca Martina",
        "Aguirre Fatala, Bianca Martina",
    )


async def _login(client: AsyncClient, username: str, password: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _mock_httpx_client(get_response: httpx.Response | None = None, post_response: httpx.Response | None = None):
    mock_client = AsyncMock()
    if get_response is not None:
        mock_client.get = AsyncMock(return_value=get_response)
    if post_response is not None:
        mock_client.post = AsyncMock(return_value=post_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    return mock_client


@pytest.mark.asyncio
async def test_phase6_split_names_enrollment_and_backward_compat(
    client: AsyncClient,
) -> None:
    admin_headers = await _login(client, "admin_test", "Password123!")

    ev = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Split Nombres 2026",
            "costo_base": "45000.00",
            "fecha_inicio": "2026-07-10",
            "fecha_fin": "2026-07-13",
        },
    )
    assert ev.status_code == 201, ev.text
    event_id = ev.json()["id"]

    # Create with explicit apellido + nombre
    enr1 = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "50123456",
                "apellido": "de la Horra",
                "nombre": "Sabrina",
                "fecha_nacimiento": "2010-03-14",
                "sexo": "F",
                "direccion": "Belgrano 220",
                "tutor_nombre": "Ana de la Horra",
                "tutor_telefono": "3572111222",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr1.status_code == 201, enr1.text
    p1 = enr1.json()["persona"]
    assert p1["apellido"] == "de la Horra"
    assert p1["nombre"] == "Sabrina"
    assert p1["nombre_completo"] == "de la Horra Sabrina"

    # Update explicit apellido + nombre and check nombre_completo sync
    upd = await client.put(
        f"/api/v1/enrollments/{enr1.json()['id']}",
        headers=admin_headers,
        json={"apellido": "de la Horra", "nombre": "Sabrina Lucía"},
    )
    assert upd.status_code == 200, upd.text
    p1_upd = upd.json()["persona"]
    assert p1_upd["nombre"] == "Sabrina Lucía"
    assert p1_upd["nombre_completo"] == "de la Horra Sabrina Lucía"

    # Backward compatibility: create with only nombre_completo
    enr2 = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "50654321",
                "nombre_completo": "Acosta Máximo Enrique",
                "fecha_nacimiento": "2011-05-01",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr2.status_code == 201, enr2.text
    p2 = enr2.json()["persona"]
    assert p2["apellido"] == "Acosta"
    assert p2["nombre"] == "Máximo Enrique"


@pytest.mark.asyncio
async def test_phase6_sami_verification_and_admin_saac_bypass(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "secret-phase6")

    admin_headers = await _login(client, "admin_test", "Password123!")
    ev = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Verif SAMI 2026",
            "costo_base": "50000.00",
            "fecha_inicio": "2026-08-01",
            "fecha_fin": "2026-08-04",
        },
    )
    assert ev.status_code == 201
    event_id = ev.json()["id"]

    # 1. Mandatory exception: administrador@saac bypasses SAMI check completely
    with patch("app.api.v1.events.httpx.AsyncClient") as mock_cls:
        bypass_resp = await client.post(
            f"/api/v1/events/{event_id}/invitations",
            headers=admin_headers,
            json={"email": "administrador@saac", "rol": "Admin"},
        )
        assert bypass_resp.status_code == 201, bypass_resp.text
        mock_cls.assert_not_called()

    # 2. Email NOT in SAMI -> 404 with existsInSami: false
    not_found_mock = _mock_httpx_client(
        get_response=httpx.Response(200, json={"exists": False})
    )
    with patch("app.api.v1.events.httpx.AsyncClient", return_value=not_found_mock):
        resp_404 = await client.post(
            f"/api/v1/events/{event_id}/invitations",
            headers=admin_headers,
            json={"email": "externo.desconocido@example.com", "rol": "Profe"},
        )
    assert resp_404.status_code == 404, resp_404.text
    assert resp_404.json()["existsInSami"] is False

    # 3. Email EXISTS in SAMI -> auto-creates local user & accepts invite
    found_mock = _mock_httpx_client(
        get_response=httpx.Response(
            200,
            json={
                "exists": True,
                "usuario": {
                    "id": "sami-u-99",
                    "email": "profe.sami@rdv.org",
                    "nombre": "Marcos SAMI",
                    "avatarUrl": "https://cdn.example/marcos.png",
                    "activo": True,
                },
            },
        )
    )
    with patch("app.api.v1.events.httpx.AsyncClient", return_value=found_mock):
        resp_ok = await client.post(
            f"/api/v1/events/{event_id}/invitations",
            headers=admin_headers,
            json={"email": "profe.sami@rdv.org", "rol": "Profe"},
        )
    assert resp_ok.status_code == 201, resp_ok.text
    assert resp_ok.json()["estado"] == "ACCEPTED"

    collabs = await client.get(
        f"/api/v1/events/{event_id}/collaborators",
        headers=admin_headers,
    )
    assert collabs.status_code == 200
    matched = [
        c for c in collabs.json()["colaboradores"] if c["email"] == "profe.sami@rdv.org"
    ]
    assert len(matched) == 1
    assert matched[0]["nombre_completo"] == "Marcos SAMI"
    assert matched[0]["avatar_url"] == "https://cdn.example/marcos.png"
    assert matched[0]["is_external"] is False


@pytest.mark.asyncio
async def test_phase6_external_invites_lifecycle_and_rbac(
    client: AsyncClient,
) -> None:
    admin_headers = await _login(client, "admin_test", "Password123!")
    cocina_headers = await _login(client, "cocina_test", "Password123!")

    ev = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Externos 2026",
            "costo_base": "60000.00",
            "fecha_inicio": "2026-11-05",
            "fecha_fin": "2026-11-08",
        },
    )
    assert ev.status_code == 201
    event_id = ev.json()["id"]

    # Non-admin gets 403 on all external-invite endpoints
    for method, path, body in [
        ("POST", f"/api/v1/events/{event_id}/external-invites", {"rol": "Profe", "vigencia": "24h"}),
        ("GET", f"/api/v1/events/{event_id}/external-invites", None),
        ("DELETE", f"/api/v1/events/{event_id}/external-invites/1", None),
    ]:
        resp = await client.request(method, path, headers=cocina_headers, json=body)
        assert resp.status_code == 403, f"{method} {path} expected 403, got {resp.status_code}"

    # Admin creates invite
    create_inv = await client.post(
        f"/api/v1/events/{event_id}/external-invites",
        headers=admin_headers,
        json={
            "rol": "Medico",
            "vigencia": "72h",
            "email": "doctora.invitada@externo.org",
        },
    )
    assert create_inv.status_code == 201, create_inv.text
    inv_data = create_inv.json()
    token = inv_data["token"]
    assert inv_data["invite_path"] == f"/invitacion-externa/{token}"

    # Admin lists invites
    list_inv = await client.get(
        f"/api/v1/events/{event_id}/external-invites",
        headers=admin_headers,
    )
    assert list_inv.status_code == 200
    assert any(i["token"] == token for i in list_inv.json())

    # Public validation endpoint works without auth
    pub_info = await client.get(f"/api/v1/auth/external-invite/{token}")
    assert pub_info.status_code == 200, pub_info.text
    assert pub_info.json()["event_name"] == "Campa Externos 2026"
    assert pub_info.json()["rol"] == "Medico"
    assert pub_info.json()["email"] == "doctora.invitada@externo.org"

    # Public accept creates external user & returns JWT
    accept_resp = await client.post(
        f"/api/v1/auth/external-invite/{token}/accept",
        json={
            "nombre_completo": "Dra. Carla Externa",
            "email": "doctora.invitada@externo.org",
            "password": "SafePassword123!",
        },
    )
    assert accept_resp.status_code == 201, accept_resp.text
    accept_body = accept_resp.json()
    assert accept_body["user"]["is_external"] is True
    assert accept_body["access_token"]

    # Reuse rejected with 410 Gone
    reuse = await client.get(f"/api/v1/auth/external-invite/{token}")
    assert reuse.status_code == 410

    # External user sees the event with assigned role Medico
    ext_headers = {"Authorization": f"Bearer {accept_body['access_token']}"}
    ext_events = await client.get("/api/v1/events/", headers=ext_headers)
    assert ext_events.status_code == 200
    assert any(e["id"] == event_id and e["mi_rol"] == "Medico" for e in ext_events.json())

    # Collaborators list marks user as external
    collabs = await client.get(
        f"/api/v1/events/{event_id}/collaborators",
        headers=admin_headers,
    )
    ext_collab = [
        c for c in collabs.json()["colaboradores"] if c["email"] == "doctora.invitada@externo.org"
    ]
    assert len(ext_collab) == 1
    assert ext_collab[0]["is_external"] is True

    # Revoke a second invite -> public validation returns 410
    inv2 = await client.post(
        f"/api/v1/events/{event_id}/external-invites",
        headers=admin_headers,
        json={"rol": "Cocina", "vigencia": "24h"},
    )
    assert inv2.status_code == 201
    inv2_id = inv2.json()["id"]
    inv2_token = inv2.json()["token"]

    del_resp = await client.delete(
        f"/api/v1/events/{event_id}/external-invites/{inv2_id}",
        headers=admin_headers,
    )
    assert del_resp.status_code == 204
    revoked_info = await client.get(f"/api/v1/auth/external-invite/{inv2_token}")
    assert revoked_info.status_code == 410


@pytest.mark.asyncio
async def test_phase6_expanded_sami_sync_non_destructive(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "secret-sync-6")

    admin_headers = await _login(client, "admin_test", "Password123!")
    ev = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Sync Campos 2026",
            "costo_base": "50000.00",
            "fecha_inicio": "2026-12-01",
            "fecha_fin": "2026-12-04",
        },
    )
    assert ev.status_code == 201
    event_id = ev.json()["id"]

    # Pre-create person with local direccion & blank tutor fields
    enr_local = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "48111222",
                "apellido": "Gómez",
                "nombre": "Lucía",
                "fecha_nacimiento": "2010-01-10",
                "sexo": "F",
                "direccion": "Dirección Local Existente 123",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr_local.status_code == 201

    # Import from SAMI: should NOT overwrite local direccion, MUST fill missing tutor fields
    imp_resp = await client.post(
        f"/api/v1/events/{event_id}/import-from-sami",
        headers=admin_headers,
        json={
            "role": "Acampante",
            "personas": [
                {
                    "samiPersonaId": "sami-lucia-1",
                    "dni": "48111222",
                    "apellido": "Gómez",
                    "nombre": "Lucía",
                    "nombreCompleto": "Gómez Lucía",
                    "domicilio": "Domicilio Viejo SAMI",
                    "tutorNombre": "Marta Gómez",
                    "telefonoEmergencia": "3572888999",
                },
                {
                    "samiPersonaId": "sami-nuevo-2",
                    "dni": "49222333",
                    "apellido": "Del Valle",
                    "nombre": "Pedro",
                    "nombreCompleto": "Del Valle Pedro",
                    "fechaNacimiento": "2009-09-09",
                    "sexo": "M",
                    "domicilio": "San Martín 500",
                    "tutorNombre": "Rosa Del Valle",
                    "telefonoEmergencia": "3572333444",
                },
            ],
        },
    )
    assert imp_resp.status_code == 200, imp_resp.text
    assert imp_resp.json()["creados"] == 1
    assert imp_resp.json()["yaInscriptos"] == 1

    # Export candidates verifies split fields + domicilio + tutor + emergencia
    export_resp = await client.get(
        f"/api/v1/events/{event_id}/export-sami-candidates",
        headers={"X-Ecosistema-Key": "secret-sync-6"},
    )
    assert export_resp.status_code == 200, export_resp.text
    by_dni = {p["dni"]: p for p in export_resp.json()["personas"]}

    assert by_dni["48111222"]["domicilio"] == "Dirección Local Existente 123"
    assert by_dni["48111222"]["tutorNombre"] == "Marta Gómez"
    assert by_dni["48111222"]["telefonoEmergencia"] == "3572888999"

    assert by_dni["49222333"]["apellido"] == "Del Valle"
    assert by_dni["49222333"]["nombre"] == "Pedro"
    assert by_dni["49222333"]["domicilio"] == "San Martín 500"
    assert by_dni["49222333"]["tutorNombre"] == "Rosa Del Valle"
    assert by_dni["49222333"]["telefonoEmergencia"] == "3572333444"
