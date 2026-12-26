# SAAC — Software de Administración de Adolescentes y Campamentos

**Versión actual:** `v1.0.0` · **"Campamento Base"**  
**Organización:** Iglesia Cristiana Evangélica Río de Vida · Río II  
**Producción:** https://saac-gules.vercel.app

Plataforma web y **PWA Offline-First** para gestionar de punta a punta campamentos, retiros y actividades de **Iglesia Río de Vida (Río II)**: inscripciones, ficha unificada de campamentistas, finanzas y planes de cuotas opcionales, salud y cocina, grupos, transporte multi-vehículo, reportes/planillas de seguro e integración bidireccional con **SAMI**.

---

## Arquitectura y Stack

| Capa | Tecnología |
| :--- | :--- |
| **Backend API** | FastAPI + SQLAlchemy 2.0 Async + `asyncpg` + Pydantic v2 (`APP_VERSION = "1.0.0"`) |
| **Base de Datos** | PostgreSQL (Supabase en producción; SQLite `aiosqlite` para tests) |
| **Exportaciones** | ReportLab (PDF A4/A5, Ticket 80mm, Seguro, Colectivo, Equipos) + OpenPyXL (Excel `.xlsx`) |
| **Seguridad y Auth** | PyJWT (7 días para uso sin señal), bcrypt, Google OAuth 2.0, Brevo HTTPS / SMTP, SSO ticket único SAMI |
| **Frontend PWA** | React 18 + Vite 5 + Tailwind CSS + Zustand + TanStack Query + Framer Motion + Lucide React |
| **Offline-First** | IndexedDB con Dexie.js (`src/lib/db.ts`) y cola de sincronización al recuperar señal |

### Identidad Visual por Defecto
- **Tema y logo por defecto:** **`Verde Salvia`** (`/brand/rdv-verde-salvia.webp`) en Login, `/invitacion-externa/:token`, `AppSplashScreen`, Header, Sidebar e Inicio.
- **6 paletas seleccionables:** *Verde Salvia*, *Crema & Bosque*, *Tierra & Arena*, *Bosque Nocturno*, *Monocromático Claro* y *Monocromático Oscuro*.

---

## Estructura del Proyecto

```text
SAAC/
├── app/
│   ├── api/v1/              # Routers FastAPI (auth, events, persons, enrollments, financial, medical, subgroups, logistics, users, webhooks, admin_import)
│   ├── core/                # config.py, database.py, exceptions.py
│   ├── domain/              # Reglas puras (incl. name_utils.py para apellidos compuestos en español)
│   ├── models/              # ORM (event_access, financial, medical, subgroups, logistics, auth_verification)
│   ├── repositories/        # SQLAlchemy repositories + models.py principal
│   ├── schemas/             # Pydantic v2 DTOs
│   └── main.py              # App factory, CORS, create_all e idempotente _ensure_schema_columns
├── frontend/
│   └── src/
│       ├── components/      # mobile/ (SwipeableTabPager, UnifiedSideMenu, PullToRefresh), ui/, modals/
│       ├── pages/           # Dashboard, Campers, CamperProfile, Finances, Health, Groups, Transport, Reports, EventSettings, Settings, Team, Login, ExternalInvite
│       ├── lib/             # api.ts, db.ts, themes.ts, version.ts, format.ts
│       └── store/           # useAppStore.ts, useAuthStore.ts
├── docs/                    # Documentación técnica y operativa completa
├── tests/                   # Suite pytest async
├── CHANGELOG.md
└── pyproject.toml
```

---

## Puesta en Marcha Local

### 1. Backend (FastAPI)
```powershell
# Crear/activar entorno virtual e instalar dependencias
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

# Configurar .env (DATABASE_URL, SECRET_KEY, SAMI_API_URL, ECOSISTEMA_API_KEY, etc.)
# Ejecutar servidor
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- Swagger UI: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/health` (`{"status":"ok","version":"1.0.0",...}`)

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
- App local: `http://localhost:5173`

### 3. Pruebas y Build
```powershell
# Backend tests (desde ./SAAC)
.\.venv\Scripts\python.exe -m pytest -q

# Frontend typecheck y build (desde ./SAAC/frontend)
npm run build
```

---

## Variables de Entorno Principales

| Variable | Uso |
| :--- | :--- |
| `DATABASE_URL` | Cadena async SQLAlchemy (`postgresql+asyncpg://...`) |
| `SECRET_KEY` | Firma JWT (`HS256`, expiración 7 días) |
| `SAMI_API_URL` | URL base del backend de SAMI para proxy S2S |
| `ECOSISTEMA_API_KEY` | Secreto S2S compartido (`X-Ecosistema-Key`) — nunca expuesto al frontend |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 Google Sign-In |
| `BREVO_API_KEY` / `SMTP_*` | Envío de códigos de verificación e invitaciones |
| `GOOGLE_FORMS_WEBHOOK_SECRET` | Validación opcional de webhook Google Forms |
| `CORS_ORIGINS` | Orígenes permitidos |

---

## Documentación

| Documento | Descripción |
| :--- | :--- |
| [01-vision-y-roles.md](./docs/01-vision-y-roles.md) | Ciclo de vida, matriz RBAC de 6 roles e invitaciones externas |
| [02-arquitectura-y-modelo-datos.md](./docs/02-arquitectura-y-modelo-datos.md) | Arquitectura backend/frontend, IndexedDB y DER Mermaid real |
| [03-integracion-sami.md](./docs/03-integracion-sami.md) | Contrato S2S, SSO, matching en cascada y verificación de emails |
| [04-ux-mobile-y-offline.md](./docs/04-ux-mobile-y-offline.md) | Diseño mobile-first, temas, `Verde Salvia`, fixes iOS y offline |
| [05-manual-de-usuario.md](./docs/05-manual-de-usuario.md) | Manual operativo (+30 UX) paso a paso por rol |
| [06-guia-despliegue-produccion.md](./docs/06-guia-despliegue-produccion.md) | Despliegue en Render + Supabase + Vercel |
| [CHANGELOG.md](./CHANGELOG.md) | Historial inaugural `v1.0.0 · "Campamento Base"` |
