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
import app.repositories.sqlalchemy.models  # noqa: F401  (register all ORM models before create_all)
from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    BusinessRuleViolationError,
    DomainValidationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)


def _ensure_schema_columns(sync_conn) -> None:
    """Idempotently add new nullable columns to existing tables when missing."""
    inspector = inspect(sync_conn)
    if "persons" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("persons")}
        if "sami_persona_id" not in cols:
            sync_conn.execute(
                text("ALTER TABLE persons ADD COLUMN sami_persona_id VARCHAR(64)")
            )
        if "apellido" not in cols:
            sync_conn.execute(
                text("ALTER TABLE persons ADD COLUMN apellido VARCHAR(120)")
            )
        if "nombre" not in cols:
            sync_conn.execute(
                text("ALTER TABLE persons ADD COLUMN nombre VARCHAR(120)")
            )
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
    if "users" in inspector.get_table_names():
        u_cols = {c["name"] for c in inspector.get_columns("users")}
        if "is_external" not in u_cols:
            dialect_name = getattr(sync_conn.dialect, "name", "")
            default_expr = "0" if dialect_name == "sqlite" else "FALSE"
            sync_conn.execute(
                text(
                    f"ALTER TABLE users ADD COLUMN is_external BOOLEAN NOT NULL DEFAULT {default_expr}"
                )
            )
    if "payments" in inspector.get_table_names():
        p_cols = {c["name"] for c in inspector.get_columns("payments")}
        if "cuota_id" not in p_cols:
            sync_conn.execute(
                text("ALTER TABLE payments ADD COLUMN cuota_id INTEGER")
            )
        if "concepto" not in p_cols:
            sync_conn.execute(
                text("ALTER TABLE payments ADD COLUMN concepto VARCHAR(120)")
            )
    if "event_installment_plans" in inspector.get_table_names():
        ip_cols = {
            c["name"] for c in inspector.get_columns("event_installment_plans")
        }
        if "template_id" not in ip_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE event_installment_plans ADD COLUMN template_id INTEGER"
                )
            )
    if "enrollments" in inspector.get_table_names():
        e_cols = {c["name"] for c in inspector.get_columns("enrollments")}
        if "installment_template_id" not in e_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE enrollments ADD COLUMN installment_template_id INTEGER"
                )
            )
    if "transport_vehicles" in inspector.get_table_names():
        tv_cols = {
            c["name"] for c in inspector.get_columns("transport_vehicles")
        }
        if "responsable_nombre" not in tv_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE transport_vehicles ADD COLUMN responsable_nombre VARCHAR(120)"
                )
            )
        if "responsable_telefono" not in tv_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE transport_vehicles ADD COLUMN responsable_telefono VARCHAR(50)"
                )
            )
    if "events" in inspector.get_table_names():
        ev_cols = {c["name"] for c in inspector.get_columns("events")}
        if "es_general_iglesia" not in ev_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE events ADD COLUMN es_general_iglesia BOOLEAN DEFAULT TRUE"
                )
            )
        if "ministerio_id" not in ev_cols:
            sync_conn.execute(
                text("ALTER TABLE events ADD COLUMN ministerio_id VARCHAR(80)")
            )
        if "ministerio_nombre" not in ev_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE events ADD COLUMN ministerio_nombre VARCHAR(150)"
                )
            )
        if "ubicacion_url" not in ev_cols:
            sync_conn.execute(
                text("ALTER TABLE events ADD COLUMN ubicacion_url VARCHAR(500)")
            )
        if "coordenadas" not in ev_cols:
            sync_conn.execute(
                text("ALTER TABLE events ADD COLUMN coordenadas VARCHAR(80)")
            )


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    """Manage application startup (ensure new ORM tables exist) and graceful shutdown."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.run_sync(_ensure_schema_columns)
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
