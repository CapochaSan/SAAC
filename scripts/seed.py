"""Seed script to ensure default RBAC roles and an initial Admin user exist.

Usage:
    python -m scripts.seed
"""
from __future__ import annotations

import asyncio
import os

from app.core.database import AsyncSessionLocal
from app.domain.enums import RoleName
from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository
from app.schemas.auth import UserCreate
from app.services.auth_service import AuthService


async def seed() -> None:
    admin_username = os.getenv("SAAC_ADMIN_USERNAME", "admin")
    admin_email = os.getenv("SAAC_ADMIN_EMAIL", "admin@saac.com")
    admin_password = os.getenv("SAAC_ADMIN_PASSWORD", "AdminSAAC2026!")
    admin_full_name = os.getenv("SAAC_ADMIN_NAME", "Administrador SAAC")

    async with AsyncSessionLocal() as session:
        user_repo = SQLAlchemyUserRepository(session)
        await user_repo.ensure_default_roles()

        existing = await user_repo.get_by_username(admin_username)
        if existing is None:
            auth_service = AuthService(user_repo)
            created = await auth_service.register_user(
                UserCreate(
                    username=admin_username,
                    email=admin_email,
                    nombre_completo=admin_full_name,
                    password=admin_password,
                    roles=[RoleName.ADMIN],
                    activo=True,
                )
            )
            await session.commit()
            print(
                f"[SAAC Seed] Usuario administrador creado: "
                f"username='{created.username}', email='{created.email}'."
            )
        else:
            await session.commit()
            print(
                f"[SAAC Seed] El usuario '{admin_username}' ya existe. "
                f"Roles base verificados."
            )


if __name__ == "__main__":
    asyncio.run(seed())
