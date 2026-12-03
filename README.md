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

## Endpoints Implementados (Fase 1)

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
| `POST` | `/api/v1/enrollments/` | `Admin`, `Tesorero`, `Profe` | Registrar inscripción (por `persona_id` o `persona` embebida) |
| `GET` | `/api/v1/enrollments/event/{event_id}` | Autenticado | Listado filtrado (`rol_evento`, `estado_pago`, colectivos, restricciones alimentarias, alergias, búsqueda) |

## Ejecutar Pruebas

```bash
pytest -v
```
