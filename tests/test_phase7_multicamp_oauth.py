from datetime import date
from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.domain.enums import RoleName
from app.schemas.auth import GoogleLoginRequest, TokenResponse
from app.schemas.event import EventCreate, EventInvitationCreate
from app.schemas.subgroups import TeamRenameRequest


# ---------------------------------------------------------------------------
# Pure synchronous unit tests (runnable with pytest --noconftest)
# ---------------------------------------------------------------------------


def test_event_create_derives_year_and_accepts_ubicacion() -> None:
    dto = EventCreate(
        nombre="Campamento Otoño",
        ubicacion="Villa Carlos Paz, Córdoba",
        costo_base=Decimal("120000.00"),
        fecha_inicio=date(2026, 4, 15),
        fecha_fin=date(2026, 4, 18),
    )
    assert dto.anio == 2026
    assert dto.ubicacion == "Villa Carlos Paz, Córdoba"


def test_event_create_rejects_end_before_start() -> None:
    with pytest.raises(ValidationError):
        EventCreate(
            nombre="Fechas Inválidas",
            costo_base=Decimal("50000.00"),
            fecha_inicio=date(2026, 4, 20),
            fecha_fin=date(2026, 4, 18),
        )


def test_event_invitation_create_validates_role_and_email() -> None:
    inv = EventInvitationCreate(email="profe.nuevo@saac.org", rol=RoleName.TESORERO)
    assert inv.email == "profe.nuevo@saac.org"
    assert inv.rol == RoleName.TESORERO


def test_team_rename_request_strips_and_validates() -> None:
    req = TeamRenameRequest(nuevo_nombre="  Los Leones  ")
    assert req.nuevo_nombre == "Los Leones"

    with pytest.raises(ValidationError):
        TeamRenameRequest(nuevo_nombre=" A ")


def test_google_login_request_validates_min_length() -> None:
    with pytest.raises(ValidationError):
        GoogleLoginRequest(id_token="short")
    req = GoogleLoginRequest(id_token="a" * 32)
    assert len(req.id_token) == 32


# ---------------------------------------------------------------------------
# Full async API integration tests (Phase 7)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_phase7_multicamp_invitations_google_oauth_and_team_rename(
    client: AsyncClient,
) -> None:
    # 1. Authenticate existing non-admin user (cocina_test) and create their own camp
    login_cocina = await client.post(
        "/api/v1/auth/login",
        json={"username": "cocina_test", "password": "Password123!"},
    )
    assert login_cocina.status_code == 200
    cocina_headers = {
        "Authorization": f"Bearer {login_cocina.json()['access_token']}"
    }

    create_resp = await client.post(
        "/api/v1/events",
        headers=cocina_headers,
        json={
            "nombre": "Campa Jóvenes 2026",
            "ubicacion": "Predio El Bosque",
            "costo_base": "95000.00",
            "fecha_inicio": "2026-09-10",
            "fecha_fin": "2026-09-13",
        },
    )
    assert create_resp.status_code == 201
    camp = create_resp.json()
    camp_id = camp["id"]
    assert camp["ubicacion"] == "Predio El Bosque"
    assert camp["mi_rol"] == "Admin"

    # 2. Invite an unregistered email BEFORE that person signs up with Google
    inv_resp = await client.post(
        f"/api/v1/events/{camp_id}/invitations",
        headers=cocina_headers,
        json={"email": "nuevo.google@saac.org", "rol": "Profe"},
    )
    assert inv_resp.status_code == 201
    assert inv_resp.json()["estado"] == "PENDING"

    # 3. New user signs in via Google OAuth 2.0 and auto-claims the pending invitation
    fake_profile = {
        "sub": "google-sub-1234567890",
        "email": "nuevo.google@saac.org",
        "name": "Sofía Google",
        "picture": "https://lh3.googleusercontent.com/a/demo-avatar",
    }
    with patch(
        "app.services.auth_service.verify_google_id_token",
        new=AsyncMock(return_value=fake_profile),
    ):
        g_resp = await client.post(
            "/api/v1/auth/google",
            json={"id_token": "valid.google.id.token.for.testing.1234567890"},
        )
    assert g_resp.status_code == 200
    g_body = g_resp.json()
    assert g_body["is_new_user"] is True
    assert g_body["user"]["avatar_url"] == fake_profile["picture"]
    google_headers = {"Authorization": f"Bearer {g_body['access_token']}"}

    # 4. Invited Google user now sees the camp with role Profe
    g_events = await client.get("/api/v1/events", headers=google_headers)
    assert g_events.status_code == 200
    assert len(g_events.json()) == 1
    assert g_events.json()[0]["id"] == camp_id
    assert g_events.json()[0]["mi_rol"] == "Profe"

    # 5. SuperAdmin enrolls a camper, assigns to "Equipo 1", and renames to "Los Leones"
    login_admin = await client.post(
        "/api/v1/auth/login",
        json={"username": "admin_test", "password": "Password123!"},
    )
    admin_headers = {
        "Authorization": f"Bearer {login_admin.json()['access_token']}"
    }
    enr = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": camp_id,
            "persona": {
                "dni": "49111222",
                "nombre_completo": "Lucas Fernández",
                "fecha_nacimiento": "2010-05-10",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enr.status_code == 201
    insc_id = enr.json()["id"]

    assign = await client.post(
        f"/api/v1/events/{camp_id}/subgroups/assign",
        headers=admin_headers,
        json={
            "inscripcion_id": insc_id,
            "tipo_grupo": "EQUIPO_COMPETICION",
            "nombre_grupo": "Equipo 1",
            "es_capitan": True,
        },
    )
    assert assign.status_code == 200

    rename = await client.put(
        f"/api/v1/events/{camp_id}/subgroups/teams/Equipo%201",
        headers=admin_headers,
        json={"nuevo_nombre": "Los Leones"},
    )
    assert rename.status_code == 200
    rename_body = rename.json()
    assert rename_body["nombre_anterior"] == "Equipo 1"
    assert rename_body["nombre_nuevo"] == "Los Leones"
    assert rename_body["integrantes_actualizados"] == 1
