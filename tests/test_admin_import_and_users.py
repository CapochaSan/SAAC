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


@pytest.mark.asyncio
async def test_delete_user_guards_and_fk_safety(
    client: AsyncClient, session_factory
) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    profe_token = await _login(client, "profe_test", "Password123!")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    profe_headers = {"Authorization": f"Bearer {profe_token}"}

    me_admin = (await client.get("/api/v1/auth/me", headers=admin_headers)).json()
    admin_id = me_admin["id"]

    # 1. Create a second active admin so we can test both self-delete & last-admin guards
    second_admin_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "nombre_completo": "Admin Temporal",
            "email": "admin.temp@saac.org",
            "password": "TempPassword123!",
            "roles": ["Admin"],
        },
    )
    assert second_admin_resp.status_code == 201
    second_admin_id = second_admin_resp.json()["id"]
    second_admin_token = await _login(client, "admin.temp@saac.org", "TempPassword123!")
    second_admin_headers = {"Authorization": f"Bearer {second_admin_token}"}

    # 2. RBAC: non-admin cannot delete users
    assert (
        await client.delete(f"/api/v1/users/{second_admin_id}", headers=profe_headers)
    ).status_code == 403

    # 3. Guard: admin cannot delete their own account
    self_del = await client.delete(
        f"/api/v1/users/{admin_id}", headers=admin_headers
    )
    assert self_del.status_code == 400
    assert "propia cuenta" in self_del.json()["detail"].lower()

    # 4. Create historical records authored by second_admin (event + expense)
    ev_resp = await client.post(
        "/api/v1/events",
        headers=second_admin_headers,
        json={
            "nombre": "Campa Guard Test",
            "año": 2027,
            "ubicacion": "Predio",
            "costo_base": "100000.00",
            "costo_profe": "50000.00",
            "fecha_inicio": "2027-01-10",
            "fecha_fin": "2027-01-14",
        },
    )
    assert ev_resp.status_code == 201
    ev_id = ev_resp.json()["id"]

    exp_resp = await client.post(
        f"/api/v1/events/{ev_id}/expenses",
        headers=second_admin_headers,
        json={
            "amount": "5000.00",
            "concept": "Compra prueba",
            "category": "OTROS",
            "payment_method": "EFECTIVO",
            "date": "2027-01-10",
        },
    )
    assert exp_resp.status_code == 201

    # 5. Delete second_admin succeeds (FKs nulified, historical records preserved)
    del_ok = await client.delete(
        f"/api/v1/users/{second_admin_id}", headers=admin_headers
    )
    assert del_ok.status_code == 204

    users_after = (await client.get("/api/v1/users", headers=admin_headers)).json()["items"]
    assert all(u["id"] != second_admin_id for u in users_after)

    # Event and expense still exist after deleting creator
    assert (await client.get(f"/api/v1/events/", headers=admin_headers)).status_code == 200
    exp_list = (
        await client.get(f"/api/v1/events/{ev_id}/expenses", headers=admin_headers)
    ).json()
    assert exp_list["total_count"] == 1
    assert exp_list["items"][0]["created_by_id"] is None

    # 6. Guard: last active admin cannot be deleted (test service guard directly too)
    from app.core.exceptions import BusinessRuleViolationError
    from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository
    from app.services.auth_service import AuthService

    async with session_factory() as session:
        service = AuthService(SQLAlchemyUserRepository(session))
        with pytest.raises(BusinessRuleViolationError, match="al menos un administrador activo"):
            await service.delete_user(admin_id, actor_user_id=999999)
