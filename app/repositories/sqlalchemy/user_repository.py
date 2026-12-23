from __future__ import annotations

from typing import Dict, List, Optional, Sequence

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import EntityNotFoundError
from app.domain.entities import RoleEntity, UserEntity
from app.domain.enums import RoleName
from app.repositories.interfaces import UserRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    role_model_to_entity,
    user_model_to_entity,
)
from app.models.event_access import EventInvitationModel, UserEventRoleModel
from app.models.financial import ExpenseTransactionModel
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    OfferingAssignmentModel,
    OfferingFundModel,
    PaymentModel,
    RoleModel,
    SalesCreditModel,
    UserModel,
)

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
            .where(func.lower(UserModel.email) == email.strip().lower())
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return user_model_to_entity(model) if model else None

    async def get_by_google_sub(self, google_sub: str) -> Optional[UserEntity]:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.google_sub == google_sub)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return user_model_to_entity(model) if model else None

    async def update_google_profile(
        self,
        user_id: int,
        *,
        nombre_completo: Optional[str] = None,
        avatar_url: Optional[str] = None,
        google_sub: Optional[str] = None,
    ) -> UserEntity:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.id == user_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )
        if nombre_completo and not model.nombre_completo:
            model.nombre_completo = nombre_completo
        if avatar_url is not None:
            model.avatar_url = avatar_url
        if google_sub is not None and not model.google_sub:
            model.google_sub = google_sub
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["roles"])
        return user_model_to_entity(model)

    async def create(self, user: UserEntity) -> UserEntity:
        role_names = [role.nombre.value for role in user.roles]
        role_models: List[RoleModel] = []
        if role_names:
            stmt = select(RoleModel).where(RoleModel.nombre.in_(role_names))
            result = await self._session.execute(stmt)
            role_models = list(result.scalars().all())

        model = UserModel(
            username=user.username,
            email=user.email.strip().lower(),
            nombre_completo=user.nombre_completo,
            hashed_password=user.hashed_password,
            activo=user.activo,
            avatar_url=user.avatar_url,
            google_sub=user.google_sub,
            roles=role_models,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["roles"])
        return user_model_to_entity(model)

    async def list_users(
        self,
        *,
        role: Optional[RoleName] = None,
        activo: Optional[bool] = None,
        search: Optional[str] = None,
    ) -> List[UserEntity]:
        stmt = select(UserModel).options(selectinload(UserModel.roles))

        if role is not None:
            stmt = stmt.join(UserModel.roles).where(
                RoleModel.nombre == role.value
            )
        if activo is not None:
            stmt = stmt.where(UserModel.activo == activo)
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    UserModel.nombre_completo.ilike(pattern),
                    UserModel.email.ilike(pattern),
                    UserModel.username.ilike(pattern),
                )
            )

        stmt = stmt.order_by(UserModel.nombre_completo.asc(), UserModel.id.asc())
        result = await self._session.execute(stmt)
        models = result.scalars().unique().all()
        return [user_model_to_entity(m) for m in models]

    async def update_user(
        self,
        user_id: int,
        *,
        nombre_completo: Optional[str] = None,
        email: Optional[str] = None,
        activo: Optional[bool] = None,
        role_names: Optional[Sequence[RoleName]] = None,
    ) -> UserEntity:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.id == user_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        if nombre_completo is not None:
            model.nombre_completo = nombre_completo
        if email is not None:
            model.email = email
        if activo is not None:
            model.activo = activo
        if role_names is not None:
            names = [r.value for r in role_names]
            role_stmt = select(RoleModel).where(RoleModel.nombre.in_(names))
            role_models = list((await self._session.execute(role_stmt)).scalars().all())
            model.roles = role_models

        await self._session.flush()
        await self._session.refresh(model, attribute_names=["roles"])
        return user_model_to_entity(model)

    async def update_password(
        self, user_id: int, hashed_password: str
    ) -> UserEntity:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.id == user_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        model.hashed_password = hashed_password
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["roles"])
        return user_model_to_entity(model)

    async def delete_user(self, user_id: int) -> None:
        stmt = (
            select(UserModel)
            .options(selectinload(UserModel.roles))
            .where(UserModel.id == user_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        # Nullify historical foreign keys so deletion never fails with IntegrityError
        await self._session.execute(
            update(EventModel)
            .where(EventModel.creado_por_id == user_id)
            .values(creado_por_id=None)
        )
        await self._session.execute(
            update(EnrollmentModel)
            .where(EnrollmentModel.tarifa_override_por_id == user_id)
            .values(tarifa_override_por_id=None)
        )
        await self._session.execute(
            update(PaymentModel)
            .where(PaymentModel.registrado_por_id == user_id)
            .values(registrado_por_id=None)
        )
        await self._session.execute(
            update(SalesCreditModel)
            .where(SalesCreditModel.registrado_por_id == user_id)
            .values(registrado_por_id=None)
        )
        await self._session.execute(
            update(OfferingFundModel)
            .where(OfferingFundModel.registrado_por_id == user_id)
            .values(registrado_por_id=None)
        )
        await self._session.execute(
            update(OfferingAssignmentModel)
            .where(OfferingAssignmentModel.asignado_por_id == user_id)
            .values(asignado_por_id=None)
        )
        await self._session.execute(
            update(ExpenseTransactionModel)
            .where(ExpenseTransactionModel.created_by_id == user_id)
            .values(created_by_id=None)
        )
        await self._session.execute(
            update(UserEventRoleModel)
            .where(UserEventRoleModel.invitado_por_id == user_id)
            .values(invitado_por_id=None)
        )
        await self._session.execute(
            update(EventInvitationModel)
            .where(EventInvitationModel.invitado_por_id == user_id)
            .values(invitado_por_id=None)
        )

        # Remove owned event-access link rows explicitly (SQLite FK safety)
        await self._session.execute(
            delete(UserEventRoleModel).where(UserEventRoleModel.user_id == user_id)
        )

        # Clear secondary user_roles rows via ORM to avoid StaleDataError
        model.roles.clear()
        await self._session.delete(model)
        await self._session.flush()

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
