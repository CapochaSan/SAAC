from __future__ import annotations

from typing import Dict, List, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain.entities import RoleEntity, UserEntity
from app.domain.enums import RoleName
from app.repositories.interfaces import UserRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    role_model_to_entity,
    user_model_to_entity,
)
from app.repositories.sqlalchemy.models import RoleModel, UserModel

DEFAULT_ROLE_DESCRIPTIONS: Dict[RoleName, str] = {
    RoleName.ADMIN: "Administrador general del sistema SAAC",
    RoleName.TESORERO: "Gestión de pagos, becas y tesorería del campamento",
    RoleName.COCINA: "Consulta de restricciones alimentarias y logística de comedor",
    RoleName.PROFE: "Gestión de acampantes, grupos y seguimiento médico",
    RoleName.ENCARGADO_PIEZA: "Organización y control de habitaciones/piezas",
    RoleName.MEDICO: "Consulta y actualización de fichas médicas y alertas de salud",
}


class SQLAlchemyUserRepository(UserRepositoryInterface):
    """Async SQLAlchemy implementation of UserRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: int) -> Optional[UserEntity]:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.id == user_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return user_model_to_entity(model) if model else None

    async def get_by_username(self, username: str) -> Optional[UserEntity]:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.username == username)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return user_model_to_entity(model) if model else None

    async def get_by_email(self, email: str) -> Optional[UserEntity]:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.email == email)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return user_model_to_entity(model) if model else None

    async def create(self, user: UserEntity) -> UserEntity:
        role_names = [role.nombre.value for role in user.roles]
        role_models: List[RoleModel] = []
        if role_names:
            stmt = select(RoleModel).where(RoleModel.nombre.in_(role_names))
            result = await self._session.execute(stmt)
            role_models = list(result.scalars().all())

        model = UserModel(
            username=user.username,
            email=user.email,
            nombre_completo=user.nombre_completo,
            hashed_password=user.hashed_password,
            activo=user.activo,
            roles=role_models,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["roles"])
        return user_model_to_entity(model)

    async def get_roles_by_names(
        self, role_names: Sequence[RoleName]
    ) -> List[RoleEntity]:
        names = [role.value for role in role_names]
        if not names:
            return []
        stmt = select(RoleModel).where(RoleModel.nombre.in_(names))
        result = await self._session.execute(stmt)
        return [role_model_to_entity(model) for model in result.scalars().all()]

    async def ensure_default_roles(self) -> List[RoleEntity]:
        stmt = select(RoleModel)
        result = await self._session.execute(stmt)
        existing = {model.nombre: model for model in result.scalars().all()}

        created_any = False
        for role_name, description in DEFAULT_ROLE_DESCRIPTIONS.items():
            if role_name.value not in existing:
                role_model = RoleModel(
                    nombre=role_name.value,
                    descripcion=description,
                )
                self._session.add(role_model)
                existing[role_name.value] = role_model
                created_any = True

        if created_any:
            await self._session.flush()

        return [role_model_to_entity(model) for model in existing.values()]
