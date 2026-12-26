# 02 - Arquitectura y Modelo de Datos (SAAC `v1.0.0`)

## 1. Arquitectura General

```mermaid
flowchart TD
    UI["React 18 + Vite 5 PWA (Zustand + TanStack Query)"]
    OFF["Dexie.js / IndexedDB (src/lib/db.ts)"]
    API["FastAPI v1.0.0 (app/main.py + /api/v1)"]
    DB[("PostgreSQL (Supabase) / SQLite Tests")]
    DOCS["ReportLab (PDF) + OpenPyXL (Excel)"]
    SAMI["SAMI Core API (NestJS)"]
    EXT["Google OAuth / Brevo HTTPS / SMTP"]

    UI <-->|"Lectura y cola offline"| OFF
    UI <-->|"HTTPS / JSON + JWT (7 dias)"| API
    API <-->|"SQLAlchemy 2.0 Async"| DB
    API -->|"Exportaciones"| DOCS
    API <-->|"S2S httpx + X-Ecosistema-Key"| SAMI
    API -.->|"Auth y correos"| EXT
```

### Inicialización Idempotente de Esquema
En el arranque (`lifespan` de `app/main.py`), SAAC registra todos los modelos ORM, ejecuta `Base.metadata.create_all` y aplica `_ensure_schema_columns` de manera idempotente para asegurar que columnas nuevas (`sami_persona_id`, `apellido`, `nombre`, `coordenadas`, `responsable_nombre`, etc.) existan en bases preexistentes sin pérdida de datos.

---

## 2. Diagrama Entidad-Relación (DER) Real

Refleja las tablas reales de `SAAC/app/repositories/sqlalchemy/models.py` y `SAAC/app/models/*.py`.

```mermaid
erDiagram
    USERS ||--o{ USER_EVENT_ROLES : "tiene_rol"
    ROLES ||--o{ USER_EVENT_ROLES : "define"
    EVENTS ||--o{ USER_EVENT_ROLES : "alcance"
    EVENTS ||--o{ EVENT_INVITATIONS : "invita"
    EVENTS ||--o{ EXTERNAL_INVITES : "invita_externos"

    EVENTS ||--o{ ENROLLMENTS : "inscribe"
    PERSONS ||--o{ ENROLLMENTS : "participa"

    ENROLLMENTS ||--o{ PAYMENTS : "paga"
    ENROLLMENTS ||--o{ SALES_CREDITS : "credito_ventas"
    ENROLLMENTS ||--o{ OFFERING_ASSIGNMENTS : "recibe_ofrenda"
    OFFERING_FUNDS ||--o{ OFFERING_ASSIGNMENTS : "financia"
    EVENTS ||--o{ EXPENSE_TRANSACTIONS : "egresos"
    EVENTS ||--o{ INSTALLMENT_TEMPLATES : "plantillas_cuotas"
    EVENTS ||--o{ EVENT_INSTALLMENT_PLANS : "plan_legacy"
    ENROLLMENTS ||--o{ ENROLLMENT_INSTALLMENTS : "cuotas_opcionales"

    ENROLLMENTS ||--o| MEDICAL_RECORDS : "ficha_medica"
    EVENTS ||--o| EVENT_EMERGENCY_INFO : "info_emergencia"
    EVENTS ||--o{ GROUP_ASSIGNMENTS : "grupos"
    ENROLLMENTS ||--o{ GROUP_ASSIGNMENTS : "asigna_grupo"

    EVENTS ||--o{ TRANSPORT_VEHICLES : "flota"
    TRANSPORT_VEHICLES ||--o{ TRANSPORT_VEHICLE_PASSENGERS : "pasajeros"
    ENROLLMENTS ||--o{ TRANSPORT_VEHICLE_PASSENGERS : "asiento_tramo"
    EVENTS ||--o{ TRANSPORT_LOGISTICS : "legacy_colectivo"

    USERS {
        int id PK
        string email UK
        string password_hash
        boolean is_external "Colaborador externo"
        boolean activo
    }

    EVENTS {
        int id PK
        string nombre
        int anio
        date fecha_inicio
        date fecha_fin
        boolean es_general_iglesia
        string ministerio_id "Nullable"
        string ministerio_nombre "Nullable"
        string ubicacion_url "Nullable"
        string coordenadas "Nullable"
        string status "ACTIVE | ARCHIVED"
    }

    PERSONS {
        int id PK
        string sami_persona_id "Indexed nullable"
        string apellido "Indexed"
        string nombre "Indexed"
        string nombre_completo "Derivado para PDFs"
        string dni "Normalizado sin puntos"
        date fecha_nacimiento
        string direccion "Nullable (domicilio)"
        string tutor_nombre "Nullable"
        string tutor_telefono "Nullable"
    }

    ENROLLMENTS {
        int id PK
        int evento_id FK
        int persona_id FK
        string rol_en_evento "ACAMPANTE | PROFE | COCINA | etc."
        int installment_template_id FK "Nullable (sin default)"
        boolean asiste
    }

    MEDICAL_RECORDS {
        int id PK
        int inscripcion_id FK UK
        string obra_social
        string grupo_sanguineo
        text alergias
        text restricciones_alimentarias
        text medicacion
    }

    GROUP_ASSIGNMENTS {
        int id PK
        int evento_id FK
        int inscripcion_id FK
        string tipo "EQUIPO_COMPETICION | HABITACION | DEVOCIONAL | CUADRANTE_SERVICIO"
        string nombre_grupo
    }

    TRANSPORT_VEHICLES {
        int id PK
        int evento_id FK
        string nombre
        string tipo "COLECTIVO | TRAFIC | COMBI | AUTO | OTRO"
        string tramo "IDA | VUELTA | AMBOS"
        int capacidad_asientos
        string responsable_nombre "Nullable"
        string responsable_telefono "Nullable"
    }

    TRANSPORT_VEHICLE_PASSENGERS {
        int id PK
        int vehicle_id FK
        int inscripcion_id FK
        string tramo "IDA | VUELTA"
        boolean abordo
    }

    EXTERNAL_INVITES {
        int id PK
        int event_id FK
        string token UK
        string email
        string role
        timestamp expires_at
    }
```

### Reglas de Integridad Clave
- **Apellidos y nombres (`app/domain/name_utils.py`):** `apellido` y `nombre` se almacenan por separado con heurística para apellidos compuestos en español y preservación de comas; `nombre_completo` se mantiene sincronizado para PDFs (Seguro, Colectivo, Equipos) y recibos.
- **Cuotas opcionales sin asignación automática:** ningún participante recibe un plan general de cuotas por defecto; el estado inicial es `installment_template_id = NULL` (`Sin plan de cuotas`).
- **Transporte multi-vehículo:** un inscripto solo puede estar asignado a **un vehículo por tramo** (`IDA` o `VUELTA`) y no se permite superar `capacidad_asientos`.
- **Cronograma de actividades (`activity_categories` y `schedule_activities`):** categorías editables auto-sembradas (Reunión General, Devocional, Juego, Actividad Deportiva, Comida, Tiempo Libre), actividades por fecha/franja horaria (`hora_fin > hora_inicio`), regla `permitir_solapamiento_cronograma` (si `false`, devuelve `409 Conflict` detallando el choque) y snapshot offline en Dexie (`version(3)`, tabla `schedules`).
- **Sync de Agenda multi-día (`events`):** columnas `hora_inicio`, `hora_fin`, `sami_agenda_event_id` y `sincronizar_agenda_sami` para publicar/actualizar campamentos como Actividad Especial en SAMI.
- **Migración automática de colectivo histórico:** si un evento no posee registros en `transport_vehicles` pero sí datos previos en `transport_logistics` / `enrollments`, el endpoint `GET /api/v1/events/{event_id}/transports` crea automáticamente `Colectivo Principal` conservando quién viaja y quién abordó.
