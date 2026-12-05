import importlib.util

import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.core.exceptions import BusinessRuleViolationError
from app.domain.enums import Sexo, TipoGrupo
from app.schemas.subgroups import SubgroupAssignmentItem, normalize_tipo_grupo
from app.services.subgroup_service import (
    alphabetical_sort_key,
    validate_room_assignment_rules,
)

HAS_REPORTLAB = importlib.util.find_spec("reportlab") is not None
HAS_OPENPYXL = importlib.util.find_spec("openpyxl") is not None


# ---------------------------------------------------------------------------
# Unit Tests: Room Segregation, Bed Capacity, Captains & Alphabetical Sorting
# ---------------------------------------------------------------------------


def test_room_segregation_rejects_opposite_sex() -> None:
    # Existing room has a female occupant; attempting to add a male must fail immediately
    with pytest.raises(BusinessRuleViolationError, match="mezclar"):
        validate_room_assignment_rules(
            nombre_habitacion="Dormitorio Femenino A",
            existing_occupant_sexes={1: Sexo.FEMENINO},
            incoming_participant_sexes={2: Sexo.MASCULINO},
            existing_sexo_permitido=Sexo.FEMENINO,
        )

    # Mixing M and F in the same bulk request must also fail immediately
    with pytest.raises(BusinessRuleViolationError, match="mezclar"):
        validate_room_assignment_rules(
            nombre_habitacion="Dormitorio Mixto Ilegal",
            existing_occupant_sexes={},
            incoming_participant_sexes={1: Sexo.MASCULINO, 2: Sexo.FEMENINO},
        )


def test_room_capacity_limit_enforced() -> None:
    with pytest.raises(BusinessRuleViolationError, match="Cupo máximo"):
        validate_room_assignment_rules(
            nombre_habitacion="Cabaña 1",
            existing_occupant_sexes={1: Sexo.MASCULINO, 2: Sexo.MASCULINO},
            incoming_participant_sexes={3: Sexo.MASCULINO},
            existing_cupo_maximo=2,
        )

    # Updating an already-assigned occupant within capacity succeeds
    sexo, cupo = validate_room_assignment_rules(
        nombre_habitacion="Cabaña 1",
        existing_occupant_sexes={1: Sexo.MASCULINO, 2: Sexo.MASCULINO},
        incoming_participant_sexes={2: Sexo.MASCULINO},
        existing_cupo_maximo=2,
    )
    assert sexo == Sexo.MASCULINO
    assert cupo == 2


def test_captain_designation_and_tipo_grupo_normalization() -> None:
    assert normalize_tipo_grupo("EQUIPO_COMPETICIóN") == TipoGrupo.EQUIPO_COMPETICION
    assert normalize_tipo_grupo("habitacion") == TipoGrupo.HABITACION

    team_captain = SubgroupAssignmentItem(
        inscripcion_id=1,
        tipo_grupo="EQUIPO_COMPETICIóN",
        nombre_grupo="Equipo 1",
        es_capitan=True,
    )
    assert team_captain.es_capitan is True
    assert team_captain.tipo_grupo == TipoGrupo.EQUIPO_COMPETICION

    # es_capitan=True is rejected for non-team dimensions
    with pytest.raises(ValidationError):
        SubgroupAssignmentItem(
            inscripcion_id=1,
            tipo_grupo=TipoGrupo.HABITACION,
            nombre_grupo="Dormitorio A",
            es_capitan=True,
        )


def test_spanish_alphabetical_sort_key() -> None:
    names = ["Zapata, Lucas", "Gómez, Camila", "Álvarez, Sofía", "Benítez, Mateo"]
    ordered = sorted(names, key=alphabetical_sort_key)
    assert ordered == [
        "Álvarez, Sofía",
        "Benítez, Mateo",
        "Gómez, Camila",
        "Zapata, Lucas",
    ]


# ---------------------------------------------------------------------------
# Integration Tests: Subgroups, Strict Rooms, Transport, Insurance & Exports
# ---------------------------------------------------------------------------


async def _login(client: AsyncClient, username: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


@pytest.mark.asyncio
async def test_subgroups_rooms_captains_transport_and_insurance_workflow(
    client: AsyncClient,
) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    profe_token = await _login(client, "profe_test", "Password123!")
    cocina_token = await _login(client, "cocina_test", "Password123!")

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    profe_headers = {"Authorization": f"Bearer {profe_token}"}
    cocina_headers = {"Authorization": f"Bearer {cocina_token}"}

    # 1. Create active event
    ev_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Ados 2026",
            "año": 2026,
            "costo_base": "90000.00",
            "fecha_inicio": "2026-07-15",
            "fecha_fin": "2026-07-19",
            "activo": True,
        },
    )
    assert ev_resp.status_code == 201
    event_id = ev_resp.json()["id"]

    # 2. Enroll 4 campers in intentionally unsorted order (2F, 2M)
    campers_spec = [
        ("48111001", "Zapata, Lucas", "2010-05-10", "M"),
        ("48111002", "Gómez, Camila", "2011-08-20", "F"),
        ("48111003", "Álvarez, Sofía", "2011-01-15", "F"),
        ("48111004", "Benítez, Mateo", "2010-10-01", "M"),
    ]
    insc_ids = {}
    for dni, nombre, fnac, sexo in campers_spec:
        resp = await client.post(
            "/api/v1/enrollments/",
            headers=profe_headers,
            json={
                "evento_id": event_id,
                "persona": {
                    "dni": dni,
                    "nombre_completo": nombre,
                    "fecha_nacimiento": fnac,
                    "sexo": sexo,
                },
                "rol_evento": "Acampante",
            },
        )
        assert resp.status_code == 201
        insc_ids[nombre] = resp.json()["id"]

    # 3. HABITACION (RF-4.2): Assign 2 females to "Dormitorio Femenino A" (cupo=2)
    room_f_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "asignaciones": [
                {
                    "inscripcion_id": insc_ids["Álvarez, Sofía"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Femenino A",
                    "cupo_maximo": 2,
                },
                {
                    "inscripcion_id": insc_ids["Gómez, Camila"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Femenino A",
                    "cupo_maximo": 2,
                },
            ]
        },
    )
    assert room_f_resp.status_code == 200
    assert room_f_resp.json()["total_asignados"] == 2

    # 3a. STRICT REJECTION: Attempt to add a Male to "Dormitorio Femenino A" -> 400
    mixed_room_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "inscripcion_id": insc_ids["Benítez, Mateo"],
            "tipo_grupo": "HABITACION",
            "nombre_grupo": "Dormitorio Femenino A",
        },
    )
    assert mixed_room_resp.status_code == 400
    assert "distinto sexo" in mixed_room_resp.json()["detail"].lower()

    # 3b. STRICT REJECTION: Exceed max bed capacity (cupo=1 with 2 males) -> 400
    over_cap_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "asignaciones": [
                {
                    "inscripcion_id": insc_ids["Zapata, Lucas"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Masculino A",
                    "cupo_maximo": 1,
                },
                {
                    "inscripcion_id": insc_ids["Benítez, Mateo"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Masculino A",
                    "cupo_maximo": 1,
                },
            ]
        },
    )
    assert over_cap_resp.status_code == 400
    assert "cupo máximo" in over_cap_resp.json()["detail"].lower()

    # 3c. Assign 2 males to "Dormitorio Masculino A" with cupo_maximo=4 -> 200
    room_m_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "asignaciones": [
                {
                    "inscripcion_id": insc_ids["Zapata, Lucas"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Masculino A",
                    "cupo_maximo": 4,
                },
                {
                    "inscripcion_id": insc_ids["Benítez, Mateo"],
                    "tipo_grupo": "HABITACION",
                    "nombre_grupo": "Dormitorio Masculino A",
                    "cupo_maximo": 4,
                },
            ]
        },
    )
    assert room_m_resp.status_code == 200

    rooms_list = await client.get(
        f"/api/v1/events/{event_id}/subgroups/HABITACION",
        headers=profe_headers,
    )
    assert rooms_list.status_code == 200
    rooms_data = rooms_list.json()
    assert rooms_data["total_grupos"] == 2
    masc_room = next(
        g for g in rooms_data["grupos"] if g["nombre_grupo"] == "Dormitorio Masculino A"
    )
    assert masc_room["cantidad_masculino"] == 2
    assert masc_room["cantidad_femenino"] == 0
    assert masc_room["lugares_disponibles"] == 2

    # 4. EQUIPO_COMPETICION (RF-4.1): Assign balanced teams with Captains (C)
    teams_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "asignaciones": [
                {
                    "inscripcion_id": insc_ids["Álvarez, Sofía"],
                    "tipo_grupo": "EQUIPO_COMPETICIóN",
                    "nombre_grupo": "Equipo 1",
                    "es_capitan": True,
                },
                {
                    "inscripcion_id": insc_ids["Zapata, Lucas"],
                    "tipo_grupo": "EQUIPO_COMPETICION",
                    "nombre_grupo": "Equipo 1",
                    "es_capitan": False,
                },
                {
                    "inscripcion_id": insc_ids["Benítez, Mateo"],
                    "tipo_grupo": "EQUIPO_COMPETICION",
                    "nombre_grupo": "Equipo 2",
                    "es_capitan": True,
                },
                {
                    "inscripcion_id": insc_ids["Gómez, Camila"],
                    "tipo_grupo": "EQUIPO_COMPETICION",
                    "nombre_grupo": "Equipo 2",
                    "es_capitan": False,
                },
            ]
        },
    )
    assert teams_resp.status_code == 200

    teams_list = await client.get(
        f"/api/v1/events/{event_id}/subgroups/EQUIPO_COMPETICION",
        headers=profe_headers,
    )
    assert teams_list.status_code == 200
    teams_data = teams_list.json()
    assert teams_data["total_grupos"] == 2
    eq1 = next(g for g in teams_data["grupos"] if g["nombre_grupo"] == "Equipo 1")
    eq2 = next(g for g in teams_data["grupos"] if g["nombre_grupo"] == "Equipo 2")
    assert eq1["cantidad_masculino"] == 1
    assert eq1["cantidad_femenino"] == 1
    assert eq1["capitanes"] == ["Álvarez, Sofía"]
    assert eq1["integrantes"][0]["es_capitan"] is True
    assert eq2["capitanes"] == ["Benítez, Mateo"]

    # 4b. Move & Unassign participants across teams without affecting rooms
    move_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/assign",
        headers=profe_headers,
        json={
            "asignaciones": [
                {
                    "inscripcion_id": insc_ids["Zapata, Lucas"],
                    "tipo_grupo": "EQUIPO_COMPETICION",
                    "nombre_grupo": "Equipo 2",
                    "es_capitan": False,
                }
            ]
        },
    )
    assert move_resp.status_code == 200

    # Cocina cannot unassign participants (403)
    forbidden_unassign = await client.post(
        f"/api/v1/events/{event_id}/subgroups/unassign",
        headers=cocina_headers,
        json={
            "tipo_grupo": "EQUIPO_COMPETICION",
            "inscripcion_ids": [insc_ids["Zapata, Lucas"]],
        },
    )
    assert forbidden_unassign.status_code == 403

    # Profe unassigns two participants from EQUIPO_COMPETICION in bulk
    unassign_resp = await client.post(
        f"/api/v1/events/{event_id}/subgroups/unassign",
        headers=profe_headers,
        json={
            "tipo_grupo": "EQUIPO_COMPETICION",
            "inscripcion_ids": [
                insc_ids["Zapata, Lucas"],
                insc_ids["Gómez, Camila"],
            ],
        },
    )
    assert unassign_resp.status_code == 200
    assert unassign_resp.json()["total_removidos"] == 2
    assert set(unassign_resp.json()["inscripcion_ids"]) == {
        insc_ids["Zapata, Lucas"],
        insc_ids["Gómez, Camila"],
    }

    teams_after = (
        await client.get(
            f"/api/v1/events/{event_id}/subgroups/EQUIPO_COMPETICION",
            headers=profe_headers,
        )
    ).json()
    assert teams_after["total_integrantes"] == 2

    # Rooms dimension must remain completely intact
    rooms_after = (
        await client.get(
            f"/api/v1/events/{event_id}/subgroups/HABITACION",
            headers=profe_headers,
        )
    ).json()
    assert rooms_after["total_integrantes"] == 4

    # 5. TRANSPORT LOGISTICS (RF-5.1): Update Ida/Vuelta + check-in validation
    bad_checkin = await client.put(
        f"/api/v1/inscriptions/{insc_ids['Zapata, Lucas']}/transport",
        headers=profe_headers,
        json={
            "viaja_ida": False,
            "viaja_vuelta": True,
            "check_in_ida": True,
        },
    )
    assert bad_checkin.status_code == 400

    ok_transport = await client.put(
        f"/api/v1/inscriptions/{insc_ids['Zapata, Lucas']}/transport",
        headers=profe_headers,
        json={
            "viaja_ida": True,
            "viaja_vuelta": False,
            "check_in_ida": True,
            "check_in_vuelta": False,
            "observaciones": "Lo retira el padre el domingo",
        },
    )
    assert ok_transport.status_code == 200
    assert ok_transport.json()["viaja_ida"] is True
    assert ok_transport.json()["viaja_vuelta"] is False
    assert ok_transport.json()["check_in_ida"] is True

    # 6. INSURANCE ROSTER (RF-5.2 / CU-04): Strictly alphabetical order + sequential N° Orden
    insurance_resp = await client.get(
        f"/api/v1/events/{event_id}/reports/insurance",
        headers=profe_headers,
    )
    assert insurance_resp.status_code == 200
    roster = insurance_resp.json()
    assert roster["total_asegurados"] == 4
    assert [row["numero_orden"] for row in roster["filas"]] == [1, 2, 3, 4]
    assert [row["apellido_nombre"] for row in roster["filas"]] == [
        "Álvarez, Sofía",
        "Benítez, Mateo",
        "Gómez, Camila",
        "Zapata, Lucas",
    ]
    # Check calculated age at event start date (2026-07-15)
    # Sofía born 2011-01-15 -> 15 years old; Camila born 2011-08-20 -> 14 years old
    assert roster["filas"][0]["edad"] == 15
    assert roster["filas"][2]["edad"] == 14

    # RBAC: Cocina cannot access Insurance Roster (403)
    assert (
        await client.get(
            f"/api/v1/events/{event_id}/reports/insurance",
            headers=cocina_headers,
        )
    ).status_code == 403

    # 7. EXPORT PDF & EXCEL (RF-5.4) when libraries are installed
    if HAS_REPORTLAB:
        pdf_resp = await client.get(
            f"/api/v1/events/{event_id}/reports/export",
            headers=profe_headers,
            params={"report_type": "insurance", "format": "pdf"},
        )
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"] == "application/pdf"
        assert pdf_resp.content.startswith(b"%PDF")

    if HAS_OPENPYXL:
        xlsx_resp = await client.get(
            f"/api/v1/events/{event_id}/reports/export",
            headers=profe_headers,
            params={"report_type": "insurance", "format": "xlsx"},
        )
        assert xlsx_resp.status_code == 200
        assert (
            xlsx_resp.headers["content-type"]
            == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        assert xlsx_resp.content.startswith(b"PK")
