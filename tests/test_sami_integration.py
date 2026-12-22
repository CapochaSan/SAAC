import pytest
from httpx import AsyncClient

from app.core.config import settings


async def _login(client: AsyncClient, username: str, password: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.mark.asyncio
async def test_export_sami_candidates_auth_and_payload(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "test-ecosistema-secret")
    admin_headers = await _login(client, "admin_test", "Password123!")
    cocina_headers = await _login(client, "cocina_test", "Password123!")

    # 1. Create an event as Admin
    event_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa ADOS RDV 2026",
            "anio": 2026,
            "costo_base": "50000.00",
            "fecha_inicio": "2026-10-10",
            "fecha_fin": "2026-10-12",
        },
    )
    assert event_resp.status_code == 201, event_resp.text
    event_id = event_resp.json()["id"]

    # 2. Enroll a person with dotted DNI
    enroll_resp = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "51.451.244",
                "nombre_completo": "Aguirre Fatala, Bianca Martina",
                "fecha_nacimiento": "2011-08-20",
                "sexo": "F",
                "tutor_nombre": "Madre/Padre",
                "tutor_telefono": "3572987654",
            },
            "rol_evento": "Acampante",
        },
    )
    assert enroll_resp.status_code == 201, enroll_resp.text

    url = f"/api/v1/events/{event_id}/export-sami-candidates"

    # 3. Unauthenticated -> 401
    unauth = await client.get(url)
    assert unauth.status_code == 401

    # 4. Non-Admin (Cocina) -> 403
    forbidden = await client.get(url, headers=cocina_headers)
    assert forbidden.status_code == 403

    # 5. Invalid X-Ecosistema-Key -> 401
    bad_key = await client.get(url, headers={"X-Ecosistema-Key": "wrong-key"})
    assert bad_key.status_code == 401

    # 6. Valid X-Ecosistema-Key -> 200
    by_key = await client.get(
        url, headers={"X-Ecosistema-Key": "test-ecosistema-secret"}
    )
    assert by_key.status_code == 200, by_key.text
    data = by_key.json()
    assert data["eventId"] == str(event_id)
    assert data["eventName"] == "Campa ADOS RDV 2026"
    assert len(data["personas"]) == 1
    assert data["personas"][0]["dni"] == "51451244"
    assert data["personas"][0]["nombreCompleto"] == "Aguirre Fatala, Bianca Martina"
    assert data["personas"][0]["fechaNacimiento"] == "2011-08-20"
    assert data["personas"][0]["sexo"] == "F"
    assert data["personas"][0]["tutorNombre"] == "Madre/Padre"
    assert data["personas"][0]["tutorTelefono"] == "3572987654"

    # 7. Valid Admin JWT -> 200
    by_admin = await client.get(url, headers=admin_headers)
    assert by_admin.status_code == 200
    assert by_admin.json() == data


@pytest.mark.asyncio
async def test_sami_candidates_proxy_and_import_from_sami(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import httpx

    monkeypatch.setattr(settings, "SAMI_API_URL", "http://sami.local:3001")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "test-ecosistema-secret")

    admin_headers = await _login(client, "admin_test", "Password123!")
    cocina_headers = await _login(client, "cocina_test", "Password123!")

    # 1. Create event with costo_base=60000 and costo_profe=30000
    event_resp = await client.post(
        "/api/v1/events/",
        headers=admin_headers,
        json={
            "nombre": "Campa Invierno 2026",
            "anio": 2026,
            "costo_base": "60000.00",
            "costo_profe": "30000.00",
            "fecha_inicio": "2026-07-15",
            "fecha_fin": "2026-07-18",
        },
    )
    assert event_resp.status_code == 201, event_resp.text
    event_id = event_resp.json()["id"]

    # 2. Pre-enroll DNI 51018253 so it should be flagged yaInscriptoEnEvento=True
    pre_enroll = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "51018253",
                "nombre_completo": "Acosta Máximo Enrique",
                "fecha_nacimiento": "2011-05-14",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert pre_enroll.status_code == 201, pre_enroll.text

    # 3. Mock httpx.AsyncClient.get to return SAMI candidates
    class MockSamiResponse:
        status_code = 200

        def json(self) -> dict:
            return {
                "iglesiaId": "iglesia-1",
                "generadoEn": "2026-12-22T13:00:00Z",
                "total": 2,
                "omitidosSinDni": 1,
                "items": [
                    {
                        "samiPersonaId": "sami-1",
                        "dni": "51018253",
                        "nombreCompleto": "Acosta Máximo Enrique",
                        "fechaNacimiento": "2011-05-14",
                        "sexo": "M",
                        "telefono": "+5493572110001",
                        "email": None,
                        "tutorNombre": "Mor Estefania",
                        "tutorTelefono": "+5493572501703",
                        "estadoEclesiastico": "DISCIPULADO",
                    },
                    {
                        "samiPersonaId": "sami-2",
                        "dni": "52000111",
                        "nombreCompleto": "Pérez Sofía",
                        "fechaNacimiento": "2010-03-10",
                        "sexo": "F",
                        "telefono": "+5493572999888",
                        "email": None,
                        "tutorNombre": None,
                        "tutorTelefono": None,
                        "estadoEclesiastico": "MIEMBRO_BAUTIZADO",
                    },
                ],
            }

    orig_get = httpx.AsyncClient.get

    async def mock_get(self, url, *args, **kwargs):
        if str(url).startswith("http://sami.local"):
            return MockSamiResponse()
        return await orig_get(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "get", mock_get)

    # 4. Non-admin cannot query sami-candidates
    forbidden = await client.get(
        f"/api/v1/events/{event_id}/sami-candidates",
        headers=cocina_headers,
    )
    assert forbidden.status_code == 403

    # 5. Admin gets candidates with yaInscriptoEnEvento cross-check
    candidates_resp = await client.get(
        f"/api/v1/events/{event_id}/sami-candidates?edadMin=12&edadMax=17",
        headers=admin_headers,
    )
    assert candidates_resp.status_code == 200, candidates_resp.text
    cand_data = candidates_resp.json()
    assert cand_data["omitidosSinDni"] == 1
    assert cand_data["total"] == 2
    assert cand_data["items"][0]["dni"] == "51018253"
    assert cand_data["items"][0]["yaInscriptoEnEvento"] is True
    assert cand_data["items"][1]["dni"] == "52000111"
    assert cand_data["items"][1]["yaInscriptoEnEvento"] is False

    # 6. Import both (one already enrolled, one new) as Acampante -> idempotent
    import_resp = await client.post(
        f"/api/v1/events/{event_id}/import-from-sami",
        headers=admin_headers,
        json={
            "role": "Acampante",
            "personas": cand_data["items"],
        },
    )
    assert import_resp.status_code == 200, import_resp.text
    imp_data = import_resp.json()
    assert imp_data["creados"] == 1
    assert imp_data["yaInscriptos"] == 1
    assert imp_data["errores"] == []

    # 7. Verify new enrollment appears in event enrollments and financial summary
    enrollments_resp = await client.get(
        f"/api/v1/enrollments/event/{event_id}",
        headers=admin_headers,
    )
    assert enrollments_resp.status_code == 200
    items = enrollments_resp.json()["items"]
    assert len(items) == 2
    sofia = next(i for i in items if i["persona"]["dni"] == "52000111")
    assert sofia["rol_evento"] == "Acampante"
    assert float(sofia["tarifa_asignada"]) == 60000.0

    # 8. Enroll a third person who is NOT in SAMI, then preview visitantes
    gf_enroll = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "53000999",
                "nombre_completo": "Gómez Lucas",
                "fecha_nacimiento": "2011-01-15",
                "sexo": "M",
            },
            "rol_evento": "Acampante",
        },
    )
    assert gf_enroll.status_code == 201, gf_enroll.text

    preview_resp = await client.get(
        f"/api/v1/events/{event_id}/sami-visitantes-preview",
        headers=admin_headers,
    )
    assert preview_resp.status_code == 200, preview_resp.text
    preview_data = preview_resp.json()
    assert preview_data["totalInscriptos"] == 3
    assert preview_data["nuevosEnSami"] == 1
    assert preview_data["yaExistenEnSami"] == 2

    # 9. Sync selected new visitante to SAMI
    class MockSamiVisitantesResponse:
        status_code = 200

        def json(self) -> dict:
            return {
                "creadosComoVisitante": 1,
                "yaExistianPorDni": 0,
                "omitidos": 0,
                "detalle": [
                    {
                        "dni": "53000999",
                        "accion": "CREADO",
                        "samiPersonaId": "uuid-sami-new",
                    }
                ],
            }

    class MockSamiParticipacionesResponse:
        status_code = 200

        def json(self) -> dict:
            return {
                "registrados": 2,
                "yaRegistrados": 0,
                "noEncontrados": 0,
                "datosCompletados": 1,
                "detalle": [],
            }

    captured_participaciones_payload: dict = {}
    orig_post = httpx.AsyncClient.post

    async def mock_post(self, url, *args, **kwargs):
        url_str = str(url)
        if url_str.startswith("http://sami.local") and url_str.endswith("/visitantes"):
            return MockSamiVisitantesResponse()
        if url_str.startswith("http://sami.local") and url_str.endswith("/participaciones"):
            captured_participaciones_payload.update(kwargs.get("json") or {})
            return MockSamiParticipacionesResponse()
        return await orig_post(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "post", mock_post)

    sync_resp = await client.post(
        f"/api/v1/events/{event_id}/sync-visitantes-to-sami",
        headers=admin_headers,
        json={"dnis": ["53000999"]},
    )
    assert sync_resp.status_code == 200, sync_resp.text
    sync_data = sync_resp.json()
    assert sync_data["creadosComoVisitante"] == 1
    assert sync_data["yaExistianPorDni"] == 0
    assert sync_data["detalle"][0]["accion"] == "CREADO"

    # 10. Enroll a 4th person without SAMI link and register post-camp participations
    unlinked_enroll = await client.post(
        "/api/v1/enrollments/",
        headers=admin_headers,
        json={
            "evento_id": event_id,
            "persona": {
                "dni": "54000111",
                "nombre_completo": "Sin Vinculo",
                "fecha_nacimiento": "2012-02-20",
                "sexo": "F",
            },
            "rol_evento": "Acampante",
        },
    )
    assert unlinked_enroll.status_code == 201, unlinked_enroll.text

    part_resp = await client.post(
        f"/api/v1/events/{event_id}/register-sami-participations",
        headers=admin_headers,
    )
    assert part_resp.status_code == 200, part_resp.text
    part_data = part_resp.json()
    assert part_data["registrados"] == 2
    assert part_data["yaRegistrados"] == 0
    assert part_data["omitidosSinVinculo"] == 1
    assert part_data["totalEnviados"] == 3
    sent_ids = {p["samiPersonaId"] for p in captured_participaciones_payload.get("participantes", [])}
    assert sent_ids == {"sami-1", "sami-2", "uuid-sami-new"}


@pytest.mark.asyncio
async def test_sami_sso_login_creates_or_links_user(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import httpx

    monkeypatch.setattr(settings, "SAMI_API_URL", "http://sami.local:3001")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "test-ecosistema-secret")

    class MockSsoValidateResponse:
        status_code = 200

        def json(self) -> dict:
            return {
                "valid": True,
                "email": "sso_user@rdv.org",
                "nombre": "Usuario SSO",
                "samiPersonaId": "p-sso-1",
                "rol": "ADMIN_PASTOR",
            }

    orig_post = httpx.AsyncClient.post

    async def mock_post(self, url, *args, **kwargs):
        if str(url) == "http://sami.local:3001/api/v1/integracion/saac/sso-validate":
            return MockSsoValidateResponse()
        return await orig_post(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "post", mock_post)

    resp = await client.post(
        "/api/v1/auth/sso-sami",
        json={"ticket": "valid-one-time-ticket-123"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["access_token"]
    assert data["user"]["email"] == "sso_user@rdv.org"
    assert data["is_new_user"] is True
