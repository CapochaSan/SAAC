# SAAC - Backend Core (Fase 1)

**SAAC (Software de Administración de Adolescentes y Campamentos)** es un backend modular desarrollado en Python con **FastAPI**, **SQLAlchemy 2.0 (Async)**, **Pydantic v2**, **PostgreSQL** y **Alembic Async**, estructurado bajo principios de **Clean Architecture**.

## Arquitectura de Directorios

```text
SAAC/
├── alembic/
│   ├── versions/
│   │   └── 20261203_0001_initial_schema.py
│   ├── env.py                 # Migraciones asíncronas (async_engine_from_config)
│   └── script.py.mako
├── app/
│   ├── core/                  # Configuración, motor DB async, JWT/bcrypt, excepciones
│   ├── domain/                # Entidades puras, enums y value objects (DNI, DateRange, MoneyAmount)
│   ├── schemas/               # DTOs Pydantic v2 (entrada/salida)
│   ├── repositories/          # Interfaces (ports) + modelos/implementaciones SQLAlchemy Async
│   ├── services/              # Casos de uso y reglas de negocio
│   ├── api/                   # Dependencias RBAC + routers REST v1
│   └── main.py                # Factory de FastAPI, CORS y manejadores de errores
├── scripts/
│   └── seed.py                # Seed de roles base y usuario administrador inicial
├── tests/                     # Tests unitarios de dominio e integración API async
├── alembic.ini
├── docker-compose.yml
├── pyproject.toml
└── requirements.txt
```

## Puesta en Marcha Local

### 1. Configurar entorno virtual e instalar dependencias

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Levantar PostgreSQL y configurar variables de entorno

```bash
cp .env.example .env
docker compose up -d
```

### 3. Ejecutar migraciones asíncronas de Alembic y seed inicial

```bash
alembic upgrade head
python -m scripts.seed
```

### 4. Iniciar el servidor FastAPI

```bash
uvicorn app.main:app --reload
```

Documentación interactiva disponible en:
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## Endpoints Implementados (Fases 1, 2, 3 y 4)

| Método | Endpoint | Roles Permitidos | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Público | Login JSON y emisión de JWT |
| `POST` | `/api/v1/auth/token` | Público | Login OAuth2 form (Swagger UI Authorize) |
| `GET` | `/api/v1/auth/me` | Autenticado | Perfil y roles del usuario actual |
| `POST` | `/api/v1/auth/users` | `Admin` | Alta de usuarios con soporte multi-rol |
| `POST` | `/api/v1/events/` | `Admin` | Crear nuevo evento / campamento |
| `GET` | `/api/v1/events/` | Autenticado | Listar eventos (filtros `año`, `activo`) |
| `GET` | `/api/v1/events/{event_id}` | Autenticado | Detalle de un evento |
| `POST` | `/api/v1/persons/` | `Admin`, `Tesorero`, `Profe` | Registrar una persona |
| `GET` | `/api/v1/persons/` | Autenticado | Listar / buscar personas por nombre o DNI |
| `GET` | `/api/v1/persons/{person_id}` | Autenticado | Detalle de una persona |
| `POST` | `/api/v1/enrollments/` | `Admin`, `Tesorero`, `Profe` | Registrar inscripción (tarifa automática por rol o sobreescritura auditada) |
| `GET` | `/api/v1/enrollments/event/{event_id}` | Autenticado | Listado filtrado (`rol_evento`, `estado_pago`, colectivos, restricciones alimentarias, alergias, búsqueda) |
| `POST` | `/api/v1/payments` | `Admin`, `Tesorero` | Registrar cobranza directa (`EFECTIVO` / `TRANSFERENCIA`) |
| `POST` | `/api/v1/sales-credits` | `Admin`, `Tesorero` | Acreditar ventas de autogestión (pizzas, locro) con % cubierto automático |
| `POST` | `/api/v1/offerings/funds` | `Admin`, `Tesorero` | Registrar ingreso al pozo de ofrendas del evento |
| `POST` | `/api/v1/offerings/assign` | `Admin`, `Tesorero` | Asignar subsidios/becas del pozo de ofrendas (ACID) |
| `PATCH` | `/api/v1/inscriptions/{inscription_id}/tariff` | `Admin`, `Tesorero` | Sobreescritura manual auditada de tarifa (motivo obligatorio) |
| `GET` | `/api/v1/events/{event_id}/financial-summary` | `Admin`, `Tesorero` | Dashboard financiero consolidado del evento |
| `GET` | `/api/v1/inscriptions/{inscription_id}/statement` | `Admin`, `Tesorero`, `Profe` | Cuenta corriente individual con historial de movimientos |
| `POST` | `/api/v1/webhooks/google-forms` | Webhook (`X-Webhook-Secret` opcional) | Ingesta asíncrona `202 Accepted` con `BackgroundTasks` y upsert por DNI (CU-01) |
| `GET` | `/api/v1/events/{event_id}/medical-records` | `Admin`, `Profe`, `Cocina`, `Medico` | Listado de fichas médicas del evento (sin datos financieros) |
| `GET` | `/api/v1/events/{event_id}/kitchen-summary` | `Admin`, `Profe`, `Cocina`, `Medico` | Reporte consolidado de Cocina (menús especiales y alergias alimentarias) |
| `PUT` | `/api/v1/inscriptions/{inscription_id}/medical-record` | `Admin`, `Profe`, `Medico` | Edición manual de ficha médica desde panel administrativo/médico |
| `POST` | `/api/v1/events/{event_id}/subgroups/assign` | `Admin`, `Profe`, `EncargadoPieza` | Asignación masiva/individual a sub-grupos (regla estricta de sexo y cupo en habitaciones) |
| `GET` | `/api/v1/events/{event_id}/subgroups/{tipo_grupo}` | Autenticado | Sub-grupos conformados con integrantes, capitanes y balance de géneros |
| `PUT` | `/api/v1/inscriptions/{inscription_id}/transport` | `Admin`, `Profe`, `EncargadoPieza` | Confirmación y check-in de colectivo (Ida/Vuelta) |
| `GET` | `/api/v1/events/{event_id}/reports/insurance` | `Admin`, `Profe`, `Tesorero`, `EncargadoPieza` | Planilla para el Seguro ordenada alfabéticamente (N° Orden, Nombre, DNI, Nac., Edad) |
| `GET` | `/api/v1/events/{event_id}/reports/export` | Según tipo de reporte | Exportación binaria a PDF (`ReportLab`) o Excel `.xlsx` (`openpyxl`) |

## Ejecutar Pruebas

```bash
pytest -v
```

## Frontend Web & PWA Offline-First (`frontend/`)

Desarrollado con **React 18 + Vite + TypeScript + Tailwind CSS + Framer Motion + Zustand + React Query + Dexie.js (IndexedDB)**.

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

La interfaz se abre en `http://localhost:5173` y hace proxy automático de `/api` hacia el backend FastAPI en `http://127.0.0.1:8000`.

