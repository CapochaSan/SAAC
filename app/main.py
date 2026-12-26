import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text

logger = logging.getLogger(__name__)

from app.api.v1.router import api_v1_router
from app.core.config import settings
from app.core.database import Base, engine
from app.domain.name_utils import split_spanish_full_name
from app.utils.phone import sanitize_phone
import app.repositories.sqlalchemy.models  # noqa: F401  (register all ORM models before create_all)
from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    BusinessRuleViolationError,
    DomainValidationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)


def _add_column_if_missing(
    sync_conn,
    table_name: str,
    existing_cols: set,
    col_name: str,
    pg_definition: str,
    sqlite_definition: str,
) -> None:
    """Idempotently add a column using ADD COLUMN IF NOT EXISTS on PostgreSQL and inspector on SQLite."""
    dialect_name = getattr(sync_conn.dialect, "name", "")
    if dialect_name == "postgresql":
        sync_conn.execute(
            text(
                f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {col_name} {pg_definition}"
            )
        )
        existing_cols.add(col_name)
    elif col_name not in existing_cols:
        sync_conn.execute(
            text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {sqlite_definition}")
        )
        existing_cols.add(col_name)


def _ensure_schema_columns(sync_conn) -> None:
    """Idempotently evolve tables and add missing columns safely on existing PostgreSQL/SQLite DBs."""
    inspector = inspect(sync_conn)
    table_names = set(inspector.get_table_names())
    dialect_name = getattr(sync_conn.dialect, "name", "")

    if "external_invites" not in table_names:
        if dialect_name == "postgresql":
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS external_invites (
                        id SERIAL PRIMARY KEY,
                        token VARCHAR(128) NOT NULL UNIQUE,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        email VARCHAR(255),
                        role VARCHAR(50) NOT NULL DEFAULT 'Profe',
                        expires_at TIMESTAMPTZ NOT NULL,
                        used_at TIMESTAMPTZ,
                        used_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                        created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                        revoked BOOLEAN NOT NULL DEFAULT FALSE,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
            )
        else:
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS external_invites (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        token VARCHAR(128) NOT NULL UNIQUE,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        email VARCHAR(255),
                        role VARCHAR(50) NOT NULL DEFAULT 'Profe',
                        expires_at DATETIME NOT NULL,
                        used_at DATETIME,
                        used_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                        created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                        revoked BOOLEAN NOT NULL DEFAULT 0,
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
            )
        table_names.add("external_invites")

    if "persons" in table_names:
        cols = {c["name"] for c in inspector.get_columns("persons")}
        _add_column_if_missing(sync_conn, "persons", cols, "sami_persona_id", "VARCHAR(64)", "VARCHAR(64)")
        _add_column_if_missing(sync_conn, "persons", cols, "apellido", "VARCHAR(120)", "VARCHAR(120)")
        _add_column_if_missing(sync_conn, "persons", cols, "nombre", "VARCHAR(120)", "VARCHAR(120)")
        _add_column_if_missing(sync_conn, "persons", cols, "direccion", "VARCHAR(255)", "VARCHAR(255)")
        _add_column_if_missing(sync_conn, "persons", cols, "tutor_nombre", "VARCHAR(200)", "VARCHAR(200)")
        _add_column_if_missing(sync_conn, "persons", cols, "tutor_telefono", "VARCHAR(50)", "VARCHAR(50)")
        _add_column_if_missing(sync_conn, "persons", cols, "telefono_personal", "VARCHAR(50)", "VARCHAR(50)")
        indexes = {idx["name"] for idx in inspector.get_indexes("persons")}
        if "ix_persons_sami_persona_id" not in indexes:
            sync_conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_persons_sami_persona_id "
                    "ON persons (sami_persona_id)"
                )
            )
        if "ix_persons_apellido" not in indexes:
            sync_conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_persons_apellido "
                    "ON persons (apellido)"
                )
            )
        if "ix_persons_nombre" not in indexes:
            sync_conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_persons_nombre "
                    "ON persons (nombre)"
                )
            )
        # Idempotent backfill for existing records without split apellido/nombre
        rows_to_backfill = sync_conn.execute(
            text(
                "SELECT id, nombre_completo FROM persons "
                "WHERE (apellido IS NULL OR apellido = '') "
                "AND nombre_completo IS NOT NULL AND nombre_completo != ''"
            )
        ).fetchall()
        for row_id, full_name in rows_to_backfill:
            ap, nom = split_spanish_full_name(str(full_name))
            sync_conn.execute(
                text(
                    "UPDATE persons SET apellido = :ap, nombre = :nom WHERE id = :pid"
                ),
                {"ap": ap[:120], "nom": nom[:120], "pid": row_id},
            )

    if "users" in table_names:
        u_cols = {c["name"] for c in inspector.get_columns("users")}
        _add_column_if_missing(
            sync_conn,
            "users",
            u_cols,
            "is_external",
            "BOOLEAN NOT NULL DEFAULT FALSE",
            "BOOLEAN NOT NULL DEFAULT 0",
        )
        _add_column_if_missing(sync_conn, "users", u_cols, "avatar_url", "VARCHAR(500)", "VARCHAR(500)")
        _add_column_if_missing(sync_conn, "users", u_cols, "google_sub", "VARCHAR(128)", "VARCHAR(128)")

    if "payments" in table_names:
        p_cols = {c["name"] for c in inspector.get_columns("payments")}
        _add_column_if_missing(sync_conn, "payments", p_cols, "cuota_id", "INTEGER", "INTEGER")
        _add_column_if_missing(sync_conn, "payments", p_cols, "concepto", "VARCHAR(120)", "VARCHAR(120)")

    if "event_installment_plans" in table_names:
        ip_cols = {c["name"] for c in inspector.get_columns("event_installment_plans")}
        _add_column_if_missing(sync_conn, "event_installment_plans", ip_cols, "template_id", "INTEGER", "INTEGER")

    if "enrollments" in table_names:
        e_cols = {c["name"] for c in inspector.get_columns("enrollments")}
        _add_column_if_missing(sync_conn, "enrollments", e_cols, "installment_template_id", "INTEGER", "INTEGER")

    if "transport_vehicles" in table_names:
        tv_cols = {c["name"] for c in inspector.get_columns("transport_vehicles")}
        _add_column_if_missing(sync_conn, "transport_vehicles", tv_cols, "responsable_nombre", "VARCHAR(120)", "VARCHAR(120)")
        _add_column_if_missing(sync_conn, "transport_vehicles", tv_cols, "responsable_telefono", "VARCHAR(50)", "VARCHAR(50)")

    if "events" in table_names:
        ev_cols = {c["name"] for c in inspector.get_columns("events")}
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "is_external",
            "BOOLEAN NOT NULL DEFAULT FALSE",
            "BOOLEAN NOT NULL DEFAULT 0",
        )
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "status",
            "VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'",
            "VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'",
        )
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "es_general_iglesia",
            "BOOLEAN NOT NULL DEFAULT TRUE",
            "BOOLEAN NOT NULL DEFAULT 1",
        )
        _add_column_if_missing(sync_conn, "events", ev_cols, "ministerio_id", "VARCHAR(80)", "VARCHAR(80)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "ministerio_nombre", "VARCHAR(150)", "VARCHAR(150)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "ubicacion", "VARCHAR(255)", "VARCHAR(255)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "ubicacion_url", "VARCHAR(500)", "VARCHAR(500)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "coordenadas", "VARCHAR(80)", "VARCHAR(80)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "costo_profe", "NUMERIC(12, 2)", "NUMERIC(12, 2)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "creado_por_id", "INTEGER", "INTEGER")
        _add_column_if_missing(sync_conn, "events", ev_cols, "hora_inicio", "VARCHAR(5)", "VARCHAR(5)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "hora_fin", "VARCHAR(5)", "VARCHAR(5)")
        _add_column_if_missing(sync_conn, "events", ev_cols, "sami_agenda_event_id", "VARCHAR(100)", "VARCHAR(100)")
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "sincronizar_agenda_sami",
            "BOOLEAN NOT NULL DEFAULT FALSE",
            "BOOLEAN NOT NULL DEFAULT 0",
        )
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "permitir_solapamiento_cronograma",
            "BOOLEAN NOT NULL DEFAULT TRUE",
            "BOOLEAN NOT NULL DEFAULT 1",
        )
        _add_column_if_missing(
            sync_conn,
            "events",
            ev_cols,
            "cronograma_hitos_por_dia",
            "TEXT",
            "TEXT",
        )

    if "activity_categories" not in table_names:
        if dialect_name == "postgresql":
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS activity_categories (
                        id SERIAL PRIMARY KEY,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        nombre VARCHAR(80) NOT NULL,
                        color VARCHAR(20) NOT NULL DEFAULT '#2D6A4F',
                        icono VARCHAR(50) NOT NULL DEFAULT 'Clock',
                        orden INTEGER NOT NULL DEFAULT 0
                    )
                    """
                )
            )
        else:
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS activity_categories (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        nombre VARCHAR(80) NOT NULL,
                        color VARCHAR(20) NOT NULL DEFAULT '#2D6A4F',
                        icono VARCHAR(50) NOT NULL DEFAULT 'Clock',
                        orden INTEGER NOT NULL DEFAULT 0
                    )
                    """
                )
            )
        table_names.add("activity_categories")

    if "schedule_activities" not in table_names:
        if dialect_name == "postgresql":
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS schedule_activities (
                        id SERIAL PRIMARY KEY,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        categoria_id INTEGER REFERENCES activity_categories(id) ON DELETE SET NULL,
                        titulo VARCHAR(160) NOT NULL,
                        descripcion TEXT,
                        fecha DATE NOT NULL,
                        hora_inicio VARCHAR(5) NOT NULL,
                        hora_fin VARCHAR(5) NOT NULL,
                        ubicacion VARCHAR(150),
                        responsable VARCHAR(120),
                        notas TEXT,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
            )
        else:
            sync_conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS schedule_activities (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                        categoria_id INTEGER REFERENCES activity_categories(id) ON DELETE SET NULL,
                        titulo VARCHAR(160) NOT NULL,
                        descripcion TEXT,
                        fecha DATE NOT NULL,
                        hora_inicio VARCHAR(5) NOT NULL,
                        hora_fin VARCHAR(5) NOT NULL,
                        ubicacion VARCHAR(150),
                        responsable VARCHAR(120),
                        notas TEXT,
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
            )
        table_names.add("schedule_activities")


PRIMARY_SUPER_ADMIN_EMAIL = "santyvagnich@gmail.com"


def _ensure_superadmin_privileges(sync_conn) -> None:
    """Idempotently grant global and per-event Admin privileges to PRIMARY_SUPER_ADMIN_EMAIL if present."""
    inspector = inspect(sync_conn)
    table_names = set(inspector.get_table_names())
    if not {"users", "roles", "user_roles"}.issubset(table_names):
        return

    user_row = sync_conn.execute(
        text("SELECT id FROM users WHERE LOWER(email) = :email LIMIT 1"),
        {"email": PRIMARY_SUPER_ADMIN_EMAIL},
    ).fetchone()
    if not user_row:
        return
    user_id = int(user_row[0])

    dialect_name = getattr(sync_conn.dialect, "name", "")
    bool_true = "1" if dialect_name == "sqlite" else "TRUE"
    bool_false = "0" if dialect_name == "sqlite" else "FALSE"

    sync_conn.execute(
        text(
            f"UPDATE users SET activo = {bool_true}, is_external = {bool_false} WHERE id = :uid"
        ),
        {"uid": user_id},
    )

    role_row = sync_conn.execute(
        text("SELECT id FROM roles WHERE LOWER(nombre) = 'admin' LIMIT 1")
    ).fetchone()
    if not role_row:
        sync_conn.execute(
            text(
                "INSERT INTO roles (nombre, descripcion) "
                "VALUES ('Admin', 'Administrador General')"
            )
        )
        role_row = sync_conn.execute(
            text("SELECT id FROM roles WHERE LOWER(nombre) = 'admin' LIMIT 1")
        ).fetchone()
    if not role_row:
        return
    admin_role_id = int(role_row[0])

    has_global = sync_conn.execute(
        text(
            "SELECT 1 FROM user_roles WHERE user_id = :uid AND role_id = :rid LIMIT 1"
        ),
        {"uid": user_id, "rid": admin_role_id},
    ).fetchone()
    if not has_global:
        sync_conn.execute(
            text(
                "INSERT INTO user_roles (user_id, role_id) VALUES (:uid, :rid)"
            ),
            {"uid": user_id, "rid": admin_role_id},
        )

    if {"events", "user_event_roles"}.issubset(table_names):
        event_rows = sync_conn.execute(text("SELECT id FROM events")).fetchall()
        for (ev_id,) in event_rows:
            existing = sync_conn.execute(
                text(
                    "SELECT id, rol_evento_acceso FROM user_event_roles "
                    "WHERE user_id = :uid AND evento_id = :eid LIMIT 1"
                ),
                {"uid": user_id, "eid": int(ev_id)},
            ).fetchone()
            if not existing:
                sync_conn.execute(
                    text(
                        "INSERT INTO user_event_roles "
                        "(user_id, evento_id, rol_evento_acceso, es_creador, created_at, updated_at) "
                        "VALUES (:uid, :eid, 'Admin', "
                        + bool_false
                        + ", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
                    ),
                    {"uid": user_id, "eid": int(ev_id)},
                )
            elif str(existing[1]) != "Admin":
                sync_conn.execute(
                    text(
                        "UPDATE user_event_roles "
                        "SET rol_evento_acceso = 'Admin', updated_at = CURRENT_TIMESTAMP "
                        "WHERE id = :rid"
                    ),
                    {"rid": int(existing[0])},
                )


def _sanitize_existing_phones(sync_conn) -> None:
    """Idempotently clean trailing '.0'/'.00', scientific notation and stray characters in phone columns."""
    inspector = inspect(sync_conn)
    table_names = set(inspector.get_table_names())
    targets = [
        ("persons", "tutor_telefono"),
        ("persons", "telefono_personal"),
        ("medical_records", "tutor_telefono_emergencia"),
        ("transport_vehicles", "responsable_telefono"),
    ]
    for table_name, col_name in targets:
        if table_name not in table_names:
            continue
        cols = {c["name"] for c in inspector.get_columns(table_name)}
        if col_name not in cols:
            continue
        rows = sync_conn.execute(
            text(
                f"SELECT id, {col_name} FROM {table_name} "
                f"WHERE {col_name} IS NOT NULL AND {col_name} != ''"
            )
        ).fetchall()
        for row_id, raw_val in rows:
            cleaned = sanitize_phone(raw_val)
            if cleaned != raw_val:
                sync_conn.execute(
                    text(
                        f"UPDATE {table_name} SET {col_name} = :val WHERE id = :rid"
                    ),
                    {"val": cleaned, "rid": row_id},
                )


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    """Manage application startup (ensure new ORM tables exist) and graceful shutdown."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.run_sync(_ensure_schema_columns)
            await conn.run_sync(_sanitize_existing_phones)
            await conn.run_sync(_ensure_superadmin_privileges)
    except Exception as exc:
        logger.warning("No se pudo ejecutar create_all al iniciar: %s", exc)
    yield
    await engine.dispose()


def create_application() -> FastAPI:
    """Application factory creating and configuring the FastAPI instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "API Backend de SAAC (Software de Administración de Adolescentes y Campamentos) "
            "- Fase 1: Core RBAC, Eventos, Personas e Inscripciones."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    cors_origins = list(settings.CORS_ORIGINS)
    if "*" not in cors_origins:
        cors_origins.append("*")

    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(DomainValidationError)
    async def domain_validation_handler(
        _: Request, exc: DomainValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": exc.message},
        )

    @application.exception_handler(EntityNotFoundError)
    async def not_found_handler(
        _: Request, exc: EntityNotFoundError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": exc.message},
        )

    @application.exception_handler(EntityAlreadyExistsError)
    async def conflict_handler(
        _: Request, exc: EntityAlreadyExistsError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": exc.message},
        )

    @application.exception_handler(BusinessRuleViolationError)
    async def business_rule_handler(
        _: Request, exc: BusinessRuleViolationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"detail": exc.message},
        )

    @application.exception_handler(AuthenticationError)
    async def authentication_handler(
        _: Request, exc: AuthenticationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": exc.message},
            headers={"WWW-Authenticate": "Bearer"},
        )

    @application.exception_handler(AuthorizationError)
    async def authorization_handler(
        _: Request, exc: AuthorizationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": exc.message},
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled server error on %s %s", request.method, request.url.path)
        headers = {}
        origin = request.headers.get("origin")
        if origin:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": f"Error interno del servidor ({type(exc).__name__}): {exc}"
            },
            headers=headers,
        )

    application.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    @application.get("/health", tags=["Health"])
    async def health_check() -> dict:
        return {
            "status": "ok",
            "app": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "environment": settings.ENVIRONMENT,
        }

    return application


app = create_application()
