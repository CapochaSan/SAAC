# 03 - Integración SAMI ↔ SAAC

SAAC se conecta con **SAMI (`v1.7.0`)** mediante un patrón **proxy servidor-a-servidor** en FastAPI para que la clave compartida `ECOSISTEMA_API_KEY` **nunca** se exponga en el navegador.

---

## 1. Endpoints Puente en SAAC (protegidos por rol / gestión de evento)

| Endpoint SAAC | Endpoint SAMI | Propósito |
| :--- | :--- | :--- |
| `GET /api/v1/events/{event_id}/sami-candidates` | `GET /api/v1/integracion/saac/personas` | Lista candidatos enriquecidos (sin omitir `dni: null`), marca `yaInscriptoEnEvento` y devuelve `filtrosDisponibles`. |
| `POST /api/v1/events/{event_id}/import-from-sami` | — | Upsert idempotente en `persons` (guardando `sami_persona_id`) e inscripción en el evento sin pisar fichas médicas ni pagos. |
| `GET /api/v1/events/{event_id}/sami-visitantes-preview` | `GET /api/v1/integracion/saac/personas` | Cruza inscriptos del evento con SAMI por prioridad: `sami_persona_id` → `dni` → nombre normalizado. Devuelve `rol`, `sexo` y `edad` para filtros. |
| `POST /api/v1/events/{event_id}/sync-visitantes-to-sami` | `POST /api/v1/integracion/saac/visitantes` | Envía lotes (`timeout=60.0s`) con acciones `VINCULAR` / `CREAR`. Persiste el `sami_persona_id` devuelto. |
| `POST /api/v1/events/{event_id}/register-participations-sami` | `POST /api/v1/integracion/saac/participaciones` | Registra participación post-campamento (`timeout=60.0s`) para asistentes con `sami_persona_id` vinculado. |
| `POST /api/v1/events/{event_id}/sync-agenda-sami` (y auto-sync al guardar/archivar/eliminar) | `POST / DELETE /api/v1/integracion/saac/agenda-sync` | Upsert/eliminación idempotente por `saacEventId` como `ACTIVIDAD_ESPECIAL` multi-día en la Agenda de SAMI. |
| Verificación de equipo al invitar | `GET /api/v1/integracion/saac/usuarios/verificar` | Comprueba si un email pertenece a un usuario de SAMI (sin exponer contraseñas ni RN-06). |
| `POST /api/v1/auth/sso-exchange` | `POST /api/v1/integracion/saac/sso-validate` | Canjea ticket SSO de un solo uso (TTL 60s) por una sesión JWT de SAAC. |

---

## 2. Flujo de Single Sign-On (SSO) y Sincronización

```mermaid
sequenceDiagram
    participant U as Usuario (Navegador / PWA)
    participant SAMI_UI as SAMI Web
    participant SAMI_API as SAMI API (NestJS)
    participant SAAC_UI as SAAC Frontend
    participant SAAC_API as SAAC API (FastAPI)

    U->>SAMI_UI: Toca "Abrir SAAC (Campamentos)"
    SAMI_UI->>SAMI_UI: window.open("about:blank", "_blank") (sincrónico iOS)
    SAMI_UI->>SAMI_API: POST /api/v1/integracion/saac/sso-ticket
    SAMI_API-->>SAMI_UI: { ticket } (TTL 60s, un solo uso)
    SAMI_UI-->>SAAC_UI: Redirige nueva pestaña a /auth/sso?ticket=...
    SAAC_UI->>SAAC_API: POST /api/v1/auth/sso-exchange { ticket }
    SAAC_API->>SAMI_API: POST /api/v1/integracion/saac/sso-validate (X-Ecosistema-Key)
    SAMI_API-->>SAAC_API: Datos básicos del usuario (sin RN-06)
    SAAC_API-->>SAAC_UI: JWT de sesión SAAC (7 días)
```

---

## 3. Reglas de Matching y Política No Destructiva
- **Prioridad de matching:**
  1. `sami_persona_id` (guardado al importar, vincular o crear).
  2. `dni` normalizado (solo dígitos, sin puntos ni espacios).
  3. Nombre completo normalizado (sin tildes, minúsculas, tokenizado).
- **Campos sincronizados:** `apellido`, `nombre`, `dni`, `fecha_nacimiento`, `telefono` (exclusivo `telefono_personal`), `direccion` (`domicilio`), `tutor_nombre` (`tutorNombre`) y `tutor_telefono` (`telefonoEmergencia`).
- **Separación estricta `telefono_personal` vs `tutor_telefono`:** SAAC **jamás** usa el teléfono del tutor/emergencia como respaldo del teléfono personal al exportar, importar, previsualizar ni sincronizar hacia SAMI. Si `telefono_personal` está vacío en SAAC, la clave `telefono` se omite del envío para impedir que se sobrescriba o borre `telefonoNormalizado` en SAMI (incluso con `allowOverwrite: true`).
- **Comparación canónica de teléfonos:** Tanto SAAC (`format_whatsapp_url`) como SAMI (`formatWhatsAppUrl`) comparan teléfonos en su forma canónica, evitando falsos conflictos entre formatos locales y `+549...` (por ejemplo, `3572541892` ≡ `+5493572541892`).
- **Nunca destructivo por defecto (`allowOverwrite: false`):** los campos vacíos en origen **no** sobrescriben datos ya cargados en destino, ni se degrada el estado eclesiástico en SAMI.
- **Sincronización selectiva con detección de conflictos:**
  - `GET /api/v1/events/{event_id}/sami-visitantes-preview` devuelve `samiCurrentData` y `conflicts` comparando los valores saneados de SAAC contra SAMI.
  - En el modal **Sincronizar con SAMI**, el usuario puede elegir los campos exactos (`fieldsToSync`) y optar entre **Solo completar campos vacíos en SAMI** (por defecto) o **Permitir reemplazar datos existentes en SAMI** (`allowOverwrite: true`). Si hay conflictos activos en modo reemplazo, se muestra advertencia con diff expandible (`valor SAMI` tachado → `valor SAAC`) y confirmación explícita obligatoria.
  - Cada actualización real en SAMI queda registrada en `AuditoriaSistema` (`PERSONA_ACTUALIZADA`, compatible con rollback Super-Admin, sin RN-06).
- **Saneamiento centralizado de teléfonos:** `app/utils/phone.py` (backend) y `frontend/src/utils/phone.ts` (frontend) eliminan `.0`/`.00`, notación científica y normalizan enlaces `https://wa.me/` con regla Argentina `549` (tratando `351` sin `+` siempre como Córdoba).
- **Tolerancia a lotes grandes:** `httpx.AsyncClient(timeout=60.0)` con manejo diferenciado entre `ReadTimeout` y `ConnectError`.
- **Aislamiento RN-06:** SAAC jamás recibe ni almacena notas pastorales confidenciales ni auditorías privadas de SAMI.
