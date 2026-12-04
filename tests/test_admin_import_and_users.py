from datetime import date
from pathlib import Path

import pytest
from httpx import AsyncClient

from app.domain.enums import GrupoSanguineo, RolEvento
from app.services.excel_importer import (
    _extract_tables_from_rows,
    _parse_blood_group,
    _parse_date,
    _parse_dni_safe,
    _parse_role_evento,
    _read_uploaded_file_rows,
)

DATA_CSV_PATH = Path(__file__).resolve().parent.parent / "data" / "campa_ados_2026.csv"


def test_real_world_spreadsheet_parsers() -> None:
    assert _parse_blood_group("A positivo ") == GrupoSanguineo.A_POS
    assert _parse_blood_group("0+") == GrupoSanguineo.O_POS
    assert _parse_blood_group("0(-)") == GrupoSanguineo.O_NEG
    assert _parse_blood_group("B(-)") == GrupoSanguineo.B_NEG
    assert _parse_blood_group("Rh+") == GrupoSanguineo.DESCONOCIDO

    assert _parse_date("4/21/0012") == date(2012, 4, 21)
    assert _parse_date("2011-04-29") == date(2011, 4, 29)

    assert _parse_dni_safe("51.018.253") == "51018253"
    assert _parse_dni_safe("33333333") is None  # Test DNI ignored

    assert _parse_role_evento("Niño") == (RolEvento.NINO, False)
    assert _parse_role_evento("Cocinero") == (RolEvento.COCINA, False)
    assert _parse_role_evento("No asiste") == (RolEvento.ACAMPANTE, True)

    if DATA_CSV_PATH.exists():
        rows = _read_uploaded_file_rows(DATA_CSV_PATH.read_bytes(), DATA_CSV_PATH.name)
        tables = _extract_tables_from_rows(rows)
        assert len(tables["seguro"]) == 66
        assert len(tables["adolescentes"]) >= 54
        assert len(tables["colectivo"]) == 49
        assert len(tables["equipos"]) >= 22
        assert len(tables["forms"]) >= 36


async def _login(client: AsyncClient, username: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


@pytest.mark.asyncio
async def test_users_crud_and_excel_import_workflow(client: AsyncClient) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    profe_token = await _login(client, "profe_test", "Password123!")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    profe_headers = {"Authorization": f"Bearer {profe_token}"}

    # 1. RBAC: Non-admin cannot access /api/v1/users
    assert (
        await client.get("/api/v1/users", headers=profe_headers)
    ).status_code == 403

    # 2. Admin creates a new user without explicit username (derived from email)
    create_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "nombre_completo": "Coordinadora Finanzas",
            "email": "finanzas@saac.org",
            "password": "TempPassword123!",
            "roles": ["Tesorero"],
        },
    )
    assert create_resp.status_code == 201
    new_user = create_resp.json()
    new_user_id = new_user["id"]
    assert new_user["username"] == "finanzas"

    # 3. Admin filters users by role=Tesorero
    list_resp = await client.get(
        "/api/v1/users",
        headers=admin_headers,
        params={"role": "Tesorero", "activo": "true"},
    )
    assert list_resp.status_code == 200
    assert any(u["id"] == new_user_id for u in list_resp.json()["items"])

    # 4. Admin updates role and deactivates user
    upd_resp = await client.put(
        f"/api/v1/users/{new_user_id}",
        headers=admin_headers,
        json={
            "nombre_completo": "Coordinadora Finanzas Editada",
            "roles": ["Tesorero", "Profe"],
            "activo": False,
        },
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["activo"] is False
    assert len(upd_resp.json()["roles"]) == 2

    # 5. Admin resets password & reactivates, then user logs in with new password
    await client.put(
        f"/api/v1/users/{new_user_id}",
        headers=admin_headers,
        json={"activo": True},
    )
    reset_resp = await client.put(
        f"/api/v1/users/{new_user_id}/reset-password",
        headers=admin_headers,
        json={"new_password": "NewSecurePassword2026!"},
    )
    assert reset_resp.status_code == 200
    new_token = await _login(client, "finanzas@saac.org", "NewSecurePassword2026!")
    assert len(new_token) > 20

    # 6. Import real Campa Ados 2026 CSV via Admin endpoint
    assert DATA_CSV_PATH.exists()
    import_resp = await client.post(
        "/api/v1/admin/import-excel",
        headers=admin_headers,
        files={
            "file": (
                "campa_ados_2026.csv",
                DATA_CSV_PATH.read_bytes(),
                "text/csv",
            )
        },
    )
    assert import_resp.status_code == 200
    report = import_resp.json()
    assert report["personas_creadas"] == 65
    assert report["registros_financieros_cargados"] > 50
    assert report["asignaciones_grupos_cargadas"] == 39
    assert report["registros_transporte_cargados"] == 48
    assert report["fichas_medicas_actualizadas"] >= 30

    # 7. Verify idempotency on second import: 0 new persons, 0 duplicate financials
    reimport_resp = await client.post(
        "/api/v1/admin/import-excel",
        headers=admin_headers,
        files={
            "file": (
                "campa_ados_2026.csv",
                DATA_CSV_PATH.read_bytes(),
                "text/csv",
            )
        },
    )
    assert reimport_resp.status_code == 200
    report2 = reimport_resp.json()
    assert report2["personas_creadas"] == 0
    assert report2["personas_actualizadas"] == 65
    assert report2["registros_financieros_cargados"] == 0
