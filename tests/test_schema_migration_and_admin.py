from __future__ import annotations

from unittest.mock import AsyncMock, patch

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import create_engine, inspect, text

from app.core.config import settings
from app.main import _ensure_schema_columns, _ensure_superadmin_privileges


def test_ensure_schema_columns_is_idempotent_on_legacy_schema() -> None:
    """Simulates a legacy DB missing events.is_external/status, users.is_external/avatar_url, persons fields and external_invites."""
    engine = create_engine("sqlite:///:memory:")
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE roles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre VARCHAR(50) NOT NULL UNIQUE,
                    descripcion VARCHAR(255)
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username VARCHAR(64) NOT NULL UNIQUE,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    nombre_completo VARCHAR(200) NOT NULL,
                    hashed_password VARCHAR(255) NOT NULL,
                    activo BOOLEAN NOT NULL DEFAULT 1
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE user_roles (
                    user_id INTEGER NOT NULL,
                    role_id INTEGER NOT NULL,
                    PRIMARY KEY (user_id, role_id)
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre VARCHAR(150) NOT NULL,
                    anio INTEGER NOT NULL,
                    costo_base NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    fecha_inicio DATE NOT NULL,
                    fecha_fin DATE NOT NULL,
                    activo BOOLEAN NOT NULL DEFAULT 1
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE persons (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    dni VARCHAR(20) NOT NULL UNIQUE,
                    nombre_completo VARCHAR(200) NOT NULL,
                    fecha_nacimiento DATE NOT NULL,
                    sexo VARCHAR(20) NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO users (username, email, nombre_completo, hashed_password, activo)
                VALUES ('santy', 'santyvagnich@gmail.com', 'Santiago Vagnich', 'hash', 0)
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO events (nombre, anio, costo_base, fecha_inicio, fecha_fin, activo)
                VALUES ('Campa Legacy', 2026, 50000, '2026-01-10', '2026-01-14', 1)
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO persons (dni, nombre_completo, fecha_nacimiento, sexo)
                VALUES ('40111222', 'Pérez Juan', '2010-05-12', 'M')
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE user_event_roles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    evento_id INTEGER NOT NULL,
                    rol_evento_acceso VARCHAR(50) NOT NULL,
                    es_creador BOOLEAN NOT NULL DEFAULT 0,
                    invitado_por_id INTEGER,
                    created_at DATETIME,
                    updated_at DATETIME
                )
                """
            )
        )

        # Ejecutar dos veces para validar idempotencia estricta
        _ensure_schema_columns(conn)
        _ensure_schema_columns(conn)
        _ensure_superadmin_privileges(conn)
        _ensure_superadmin_privileges(conn)

        inspector = inspect(conn)
        assert "external_invites" in inspector.get_table_names()

        ev_cols = {c["name"] for c in inspector.get_columns("events")}
        assert {"is_external", "status", "es_general_iglesia", "ministerio_id", "ubicacion_url", "coordenadas"}.issubset(ev_cols)

        user_cols = {c["name"] for c in inspector.get_columns("users")}
        assert {"is_external", "avatar_url", "google_sub"}.issubset(user_cols)

        person_cols = {c["name"] for c in inspector.get_columns("persons")}
        assert {"sami_persona_id", "apellido", "nombre", "direccion", "tutor_nombre", "tutor_telefono"}.issubset(person_cols)

        ev_row = conn.execute(text("SELECT is_external, status FROM events LIMIT 1")).fetchone()
        assert ev_row is not None
        assert bool(ev_row[0]) is False
        assert ev_row[1] == "ACTIVE"

        user_row = conn.execute(
            text("SELECT id, activo, is_external FROM users WHERE email = 'santyvagnich@gmail.com'")
        ).fetchone()
        assert user_row is not None
        uid = int(user_row[0])
        assert bool(user_row[1]) is True
        assert bool(user_row[2]) is False

        global_admin = conn.execute(
            text(
                """
                SELECT r.nombre FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = :uid
                """
            ),
            {"uid": uid},
        ).fetchall()
        assert [r[0] for r in global_admin] == ["Admin"]

        ev_role = conn.execute(
            text("SELECT rol_evento_acceso FROM user_event_roles WHERE user_id = :uid"),
            {"uid": uid},
        ).fetchone()
        assert ev_role is not None
        assert ev_role[0] == "Admin"

        person_row = conn.execute(
            text("SELECT apellido, nombre FROM persons WHERE dni = '40111222'")
        ).fetchone()
        assert person_row == ("Pérez", "Juan")


@pytest.mark.asyncio
async def test_sami_candidates_maps_fields_without_sql_errors(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "SAMI_API_URL", "https://sami.test")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "test-key-123")

    login_res = await client.post(
        "/api/v1/auth/login",
        json={"username": "admin@saac.org", "password": "Password123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    ev_res = await client.post(
        "/api/v1/events",
        headers=headers,
        json={
            "nombre": "Campa Sync Test",
            "anio": 2026,
            "costo_base": "100000",
            "fecha_inicio": "2026-12-05",
            "fecha_fin": "2026-12-08",
        },
    )
    assert ev_res.status_code in (200, 201)
    event_id = ev_res.json()["id"]

    mock_payload = {
        "total": 1,
        "items": [
            {
                "samiPersonaId": "sami-p-001",
                "nombre": "Mateo",
                "apellido": "González",
                "dni": "48123456",
                "fechaNacimiento": "2011-03-14",
                "sexo": "M",
                "domicilio": "Belgrano 450",
                "tutorNombre": "Laura Gómez",
                "telefonoEmergencia": "3572112233",
                "estadoEclesiastico": "ASISTENTE_RECURRENTE",
                "ministerios": [{"id": "m1", "nombre": "Adolescentes"}],
            }
        ],
        "filtrosDisponibles": {
            "ministerios": [{"id": "m1", "nombre": "Adolescentes"}],
            "celulas": [],
            "estados": ["ASISTENTE_RECURRENTE"],
        },
    }

    fake_response = httpx.Response(
        200,
        json=mock_payload,
        request=httpx.Request("GET", "https://sami.test/api/v1/integracion/saac/personas"),
    )

    with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=fake_response)):
        res = await client.get(
            f"/api/v1/events/{event_id}/sami-candidates",
            headers=headers,
        )

    assert res.status_code == 200
    body = res.json()
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["nombre"] == "Mateo"
    assert item["apellido"] == "González"
    assert item["domicilio"] == "Belgrano 450"
    assert item["tutorNombre"] == "Laura Gómez"
    assert item["telefonoEmergencia"] == "3572112233"
