from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from app.api.dependencies import get_session_factory
from app.core.config import settings
from app.core.database import Base, get_db_session
from app.domain.enums import RoleName
from app.main import app
from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository
from app.schemas.auth import UserCreate
from app.services.auth_service import AuthService

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture(autouse=True)
def _isolate_sami_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Prevent local .env SAMI credentials from making live HTTP calls in tests."""
    monkeypatch.setattr(settings, "SAMI_API_URL", "")
    monkeypatch.setattr(settings, "ECOSISTEMA_API_KEY", "")


@pytest_asyncio.fixture()
async def session_factory() -> AsyncGenerator[async_sessionmaker, None]:
    engine = create_async_engine(
        TEST_DATABASE_URL,
        future=True,
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    async with factory() as session:
        user_repo = SQLAlchemyUserRepository(session)
        await user_repo.ensure_default_roles()
        auth_service = AuthService(user_repo)
        await auth_service.register_user(
            UserCreate(
                username="admin_test",
                email="admin@saac.org",
                nombre_completo="Admin Test",
                password="Password123!",
                roles=[RoleName.ADMIN],
            )
        )
        await auth_service.register_user(
            UserCreate(
                username="cocina_test",
                email="cocina@saac.org",
                nombre_completo="Cocina Test",
                password="Password123!",
                roles=[RoleName.COCINA],
            )
        )
        await auth_service.register_user(
            UserCreate(
                username="tesorero_test",
                email="tesorero@saac.org",
                nombre_completo="Tesorero Test",
                password="Password123!",
                roles=[RoleName.TESORERO],
            )
        )
        await auth_service.register_user(
            UserCreate(
                username="medico_test",
                email="medico@saac.org",
                nombre_completo="Medico Test",
                password="Password123!",
                roles=[RoleName.MEDICO],
            )
        )
        await auth_service.register_user(
            UserCreate(
                username="profe_test",
                email="profe@saac.org",
                nombre_completo="Profe Test",
                password="Password123!",
                roles=[RoleName.PROFE],
            )
        )
        await session.commit()

    yield factory

    await engine.dispose()


@pytest_asyncio.fixture()
async def client(
    session_factory: async_sessionmaker,
) -> AsyncGenerator[AsyncClient, None]:
    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    def _override_session_factory() -> async_sessionmaker:
        return session_factory

    app.dependency_overrides[get_db_session] = _override_get_db
    app.dependency_overrides[get_session_factory] = _override_session_factory
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport, base_url="http://test"
    ) as async_client:
        yield async_client
    app.dependency_overrides.clear()
