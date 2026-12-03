from decimal import Decimal

import pytest
from httpx import AsyncClient

from app.core.permissions import (
    can_access_financial_data,
    can_access_medical_data,
    can_view_account_statement,
)
from app.domain.entities import RoleEntity, UserEntity
from app.domain.enums import GrupoSanguineo, RoleName, Sexo
from app.schemas.medical import GoogleFormsWebhookPayload
from app.services.medical_service import (
    detect_dietary_categories,
    has_meaningful_text,
)


# ---------------------------------------------------------------------------
# Unit Tests: Payload Normalization, Kitchen Rules & RBAC Matrix
# ---------------------------------------------------------------------------


def test_google_forms_payload_normalization() -> None:
    payload = GoogleFormsWebhookPayload.model_validate(
        {
            "apellido_nombre": "  Sofía Martínez  ",
            "dni": " 47.654.321 ",
            "fecha_nacimiento": "2011-08-14",
            "sexo": "Femenino",
            "va_colectivo_ida": "Sí",
            "va_colectivo_vuelta": "No",
            "obra_social": "OSDE 210",
            "numero_afiliado": "1234-5678-01",
            "grupo_sanguineo": " o + ",
            "restriccion_alimentaria": "Celiaquía (harina de trigo)",
            "menu_especial": "Sin TACC",
            "tutor_nombre": "Laura Martínez",
            "tutor_telefono": "+54 9 11 4444-9999",
            "dni_dorso_url": "https://project.supabase.co/storage/v1/object/public/dni/47654321_dorso.jpg",
            "dni_reverso_url": "https://project.supabase.co/storage/v1/object/public/dni/47654321_reverso.jpg",
        }
    )

    assert payload.dni == "47654321"
    assert payload.sexo == Sexo.FEMENINO
    assert payload.va_colectivo_ida is True
    assert payload.va_colectivo_vuelta is False
    assert payload.grupo_sanguineo == GrupoSanguineo.O_POS
    assert payload.restricciones_alimentarias == "Celiaquía (harina de trigo)"
    assert payload.tutor_telefono_emergencia == "+54 9 11 4444-9999"


def test_kitchen_dietary_detection_and_negative_filtering() -> None:
    assert has_meaningful_text(None) is False
    assert has_meaningful_text("   ") is False
    assert has_meaningful_text("Ninguna") is False
    assert has_meaningful_text("No tiene") is False
    assert has_meaningful_text("Sin restricciones") is False
    assert has_meaningful_text("Alergia a mayonesa y pollo") is True

    cats_celiac = detect_dietary_categories("Sin TACC", "Celiaquía / harina de trigo")
    assert "Celiaquía / Sin TACC" in cats_celiac

    cats_allergy = detect_dietary_categories(None, "Alergia a mayonesa y pollo")
    assert "Alergia / Intolerancia Alimentaria Específica" in cats_allergy

    assert detect_dietary_categories("Ninguno", "No") == []


def test_rbac_segregation_between_medical_and_financial_roles() -> None:
    def _make_user(role: RoleName) -> UserEntity:
        return UserEntity(
            id=1,
            username=role.value.lower(),
            email=f"{role.value.lower()}@saac.org",
            nombre_completo=role.value,
            hashed_password="hash",
            roles=[RoleEntity(id=1, nombre=role)],
        )

    admin = _make_user(RoleName.ADMIN)
    tesorero = _make_user(RoleName.TESORERO)
    profe = _make_user(RoleName.PROFE)
    cocina = _make_user(RoleName.COCINA)
    medico = _make_user(RoleName.MEDICO)

    # Medical data: Admin, Profe, Cocina, Medico ONLY (excludes Tesorero)
    assert can_access_medical_data(admin) is True
    assert can_access_medical_data(profe) is True
    assert can_access_medical_data(cocina) is True
    assert can_access_medical_data(medico) is True
    assert can_access_medical_data(tesorero) is False

    # Financial data: strictly excludes Cocina and Medico
    assert can_access_financial_data(admin) is True
    assert can_access_financial_data(tesorero) is True
    assert can_access_financial_data(cocina) is False
    assert can_access_financial_data(medico) is False

    assert can_view_account_statement(cocina) is False
    assert can_view_account_statement(medico) is False


# ---------------------------------------------------------------------------
# Integration Tests: Async Webhook Ingestion, DNI Deduplication & Kitchen Report
# ---------------------------------------------------------------------------


async def _login(client: AsyncClient, username: str, password: str) -> str:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


@pytest.mark.asyncio
async def test_google_forms_webhook_deduplication_kitchen_report_and_rbac(
    client: AsyncClient,
) -> None:
    admin_token = await _login(client, "admin_test", "Password123!")
    cocina_token = await _login(client, "cocina_test", "Password123!")
    tesorero_token = await _login(client, "tesorero_test", "Password123!")
    medico_token = await _login(client, "medico_test", "Password123!")

    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    cocina_headers = {"Authorization": f"Bearer {cocina_token}"}
    tesorero_headers = {"Authorization": f"Bearer {tesorero_token}"}
    medico_headers = {"Authorization": f"Bearer {medico_token}"}

    # 1. Create active event "Campa Ados 2026" ($90,000 ARS base tariff per CU-01)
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

    # 2. First webhook submission (Camper 1 with dotted DNI, celiac menu & Supabase Storage URLs)
    #    Note: evento_id omitted intentionally -> auto-resolves active event (CU-01)
    wh_1 = await client.post(
        "/api/v1/webhooks/google-forms",
        json={
            "dni": "47.555.111",
            "apellido_nombre": "Valentina López",
            "fecha_nacimiento": "2011-04-12",
            "sexo": "Femenino",
            "direccion": "Calle Falsa 123",
            "va_colectivo_ida": "SI",
            "va_colectivo_vuelta": "SI",
            "obra_social": "Swiss Medical",
            "numero_afiliado": "SM-998877",
            "grupo_sanguineo": "A+",
            "alergias": "Alergia a penicilina",
            "afecciones_asmaticas": "Asma leve (usa salbutamol)",
            "restricciones_alimentarias": "Celiaquía - no puede consumir harina de trigo",
            "menu_especial": "Sin TACC",
            "tutor_nombre": "Roberto López",
            "tutor_telefono_emergencia": "+54 9 11 6000-1111",
            "dni_dorso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_dorso.png",
            "dni_reverso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_reverso.png",
        },
    )
    assert wh_1.status_code == 202
    assert wh_1.json()["status"] == "accepted"
    assert wh_1.json()["dni"] == "47555111"

    # 3. Second webhook submission for the SAME DNI without dots -> must DEDUPLICATE & UPDATE
    wh_1_dup = await client.post(
        "/api/v1/webhooks/google-forms",
        json={
            "dni": "47555111",
            "nombre_completo": "Valentina López García",
            "fecha_nacimiento": "2011-04-12",
            "sexo": "F",
            "va_colectivo_ida": True,
            "va_colectivo_vuelta": False,
            "obra_social": "OSDE 310",
            "numero_afiliado": "OS-112233",
            "grupo_sanguineo": "A+",
            "alergias": "Alergia a penicilina",
            "afecciones_asmaticas": "Asma leve controlada",
            "restricciones_alimentarias": "Celiaquía - sin TACC",
            "menu_especial": "Sin TACC",
            "tutor_nombre": "Roberto López",
            "tutor_telefono_emergencia": "+54 9 11 6000-2222",
            "dni_dorso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_dorso_v2.png",
            "dni_reverso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_reverso_v2.png",
        },
    )
    assert wh_1_dup.status_code == 202

    # 4. Camper 2 with food allergy (mayonesa y pollo)
    wh_2 = await client.post(
        "/api/v1/webhooks/google-forms",
        json={
            "evento_id": event_id,
            "dni": "48.222.333",
            "nombre_completo": "Tomás Fernández",
            "fecha_nacimiento": "2010-09-25",
            "sexo": "Masculino",
            "obra_social": "Galeno",
            "grupo_sanguineo": "O+",
            "restricciones_alimentarias": "Alergia a mayonesa y pollo",
            "tutor_nombre": "María Fernández",
            "tutor_telefono_emergencia": "+54 9 11 6000-3333",
        },
    )
    assert wh_2.status_code == 202

    # 5. Camper 3 with NO dietary restrictions ("Ninguna")
    wh_3 = await client.post(
        "/api/v1/webhooks/google-forms",
        json={
            "evento_id": event_id,
            "dni": "49.111.222",
            "nombre_completo": "Juan Pérez",
            "fecha_nacimiento": "2011-12-01",
            "sexo": "M",
            "grupo_sanguineo": "B-",
            "restricciones_alimentarias": "Ninguna",
            "menu_especial": "No",
        },
    )
    assert wh_3.status_code == 202

    # 6. Verify deduplication: only 3 persons and 3 enrollments exist (NOT 4!)
    enrollments_resp = await client.get(
        f"/api/v1/enrollments/event/{event_id}",
        headers=admin_headers,
    )
    assert enrollments_resp.status_code == 200
    enrollments_data = enrollments_resp.json()
    assert enrollments_data["total"] == 3

    val_enrollment = next(
        item
        for item in enrollments_data["items"]
        if item["persona"]["dni"] == "47555111"
    )
    assert val_enrollment["persona"]["nombre_completo"] == "Valentina López García"
    assert val_enrollment["estado_inscripcion"] == "Inscripción Completada"
    assert Decimal(val_enrollment["tarifa_asignada"]) == Decimal("90000.00")
    assert val_enrollment["va_colectivo_vuelta"] is False
    val_inscription_id = val_enrollment["id"]

    # 7. Verify RBAC on medical records:
    #    - Tesorero is DENIED (403)
    #    - Cocina & Medico are ALLOWED (200)
    assert (
        await client.get(
            f"/api/v1/events/{event_id}/medical-records",
            headers=tesorero_headers,
        )
    ).status_code == 403

    med_resp = await client.get(
        f"/api/v1/events/{event_id}/medical-records",
        headers=medico_headers,
    )
    assert med_resp.status_code == 200
    med_data = med_resp.json()
    assert med_data["total"] == 3

    val_med = next(
        item for item in med_data["items"] if item["dni"] == "47555111"
    )
    assert val_med["ficha_medica"]["obra_social"] == "OSDE 310"
    assert val_med["ficha_medica"]["numero_afiliado"] == "OS-112233"
    assert val_med["ficha_medica"]["grupo_sanguineo"] == "A+"
    assert "47555111_dorso_v2.png" in val_med["ficha_medica"]["dni_dorso_url"]
    # Ensure NO financial data leaks into medical records response
    assert "tarifa_asignada" not in val_med
    assert "estado_pago" not in val_med

    # 8. Manual medical record update by Medico (allowed) vs Cocina (forbidden 403)
    assert (
        await client.put(
            f"/api/v1/inscriptions/{val_inscription_id}/medical-record",
            headers=cocina_headers,
            json={"obra_social": "Intento Cocina"},
        )
    ).status_code == 403

    put_resp = await client.put(
        f"/api/v1/inscriptions/{val_inscription_id}/medical-record",
        headers=medico_headers,
        json={
            "obra_social": "OSDE 310",
            "numero_afiliado": "OS-112233",
            "grupo_sanguineo": "A+",
            "alergias": "Penicilina y picadura de abejas",
            "afecciones_cardiacas": "Ninguna",
            "afecciones_asmaticas": "Asma leve controlada",
            "condiciones_aire_libre": "Llevar inhalador en caminatas",
            "restricciones_alimentarias": "Celiaquía - sin TACC",
            "menu_especial": "Sin TACC",
            "tutor_nombre": "Roberto López",
            "tutor_telefono_emergencia": "+54 9 11 6000-2222",
            "dni_dorso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_dorso_v2.png",
            "dni_reverso_url": "https://saac.supabase.co/storage/v1/object/public/dni/47555111_reverso_v2.png",
            "observaciones_medicas": "Controlado por médico del campamento",
        },
    )
    assert put_resp.status_code == 200
    assert (
        put_resp.json()["condiciones_aire_libre"]
        == "Llevar inhalador en caminatas"
    )

    # 9. Verify Kitchen Summary Report as Cocina (200) and confirm financial isolation (403)
    kitchen_resp = await client.get(
        f"/api/v1/events/{event_id}/kitchen-summary",
        headers=cocina_headers,
    )
    assert kitchen_resp.status_code == 200
    kitchen = kitchen_resp.json()

    assert kitchen["evento_id"] == event_id
    assert kitchen["evento_nombre"] == "Campa Ados 2026"
    assert kitchen["total_inscriptos"] == 3
    # Only Valentina (celiac) and Tomás (mayonesa/pollo); Juan ("Ninguna") is excluded
    assert kitchen["total_con_restricciones_o_menu_especial"] == 2
    assert kitchen["resumen_por_categoria"]["Celiaquía / Sin TACC"] == 1
    assert (
        kitchen["resumen_por_categoria"][
            "Alergia / Intolerancia Alimentaria Específica"
        ]
        == 1
    )
    returned_dnis = {p["dni"] for p in kitchen["participantes"]}
    assert returned_dnis == {"47555111", "48222333"}
    # Zero financial data in Kitchen Summary
    for participant in kitchen["participantes"]:
        assert "tarifa_asignada" not in participant
        assert "estado_pago" not in participant
        assert "saldo_faltante" not in participant

    # Cocina & Medico are strictly excluded from financial endpoints
    assert (
        await client.get(
            f"/api/v1/events/{event_id}/financial-summary",
            headers=cocina_headers,
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/inscriptions/{val_inscription_id}/statement",
            headers=cocina_headers,
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/inscriptions/{val_inscription_id}/statement",
            headers=medico_headers,
        )
    ).status_code == 403
