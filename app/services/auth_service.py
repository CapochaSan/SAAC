from __future__ import annotations

import re
from typing import List, Optional, Tuple

from app.core.config import settings
from app.core.exceptions import (
    AuthenticationError,
    BusinessRuleViolationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.repositories.interfaces import UserRepositoryInterface
from app.schemas.auth import UserCreate, UserUpdate


def _derive_username_from_email(email: str) -> str:
    local_part = email.split("@")[0].lower()
    cleaned = re.sub(r"[^a-z0-9._-]", "", local_part)
    return cleaned if len(cleaned) >= 3 else f"usr_{cleaned}"


class AuthService:
    """Use cases for authentication, JWT issuance, and RBAC user management."""

    def __init__(self, user_repository: UserRepositoryInterface) -> None:
        self._user_repo = user_repository

    async def authenticate_and_issue_token(
        self, username: str, password: str
    ) -> Tuple[str, int, UserEntity]:
        """Validate credentials (accepting username or email) and generate a JWT."""
        identifier = username.strip()
        user = await self._user_repo.get_by_username(identifier)
        if user is None and "@" in identifier:
            user = await self._user_repo.get_by_email(identifier.lower())

        if user is None or not verify_password(password, user.hashed_password):
            raise AuthenticationError("Credenciales inválidas.")

        if not user.activo:
            raise AuthenticationError("La cuenta de usuario se encuentra inactiva.")

        access_token = create_access_token(
            subject=str(user.id),
            username=user.username,
            roles=[role.nombre.value for role in user.roles],
        )
        expires_in_seconds = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        return access_token, expires_in_seconds, user

    async def get_active_user_by_id(self, user_id: int) -> UserEntity:
        """Fetch an active user by primary key for JWT request authentication."""
        user = await self._user_repo.get_by_id(user_id)
        if user is None:
            raise AuthenticationError("Usuario no encontrado.")
        if not user.activo:
            raise AuthenticationError("La cuenta de usuario se encuentra inactiva.")
        return user

    async def register_user(self, data: UserCreate) -> UserEntity:
        """Create a new user with one or more RBAC roles."""
        email = str(data.email).lower()
        if await self._user_repo.get_by_email(email) is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un usuario con el email '{email}'."
            )

        if data.username:
            username = data.username.strip()
            if await self._user_repo.get_by_username(username) is not None:
                raise EntityAlreadyExistsError(
                    f"Ya existe un usuario con el username '{username}'."
                )
        else:
            base = _derive_username_from_email(email)
            username = base
            suffix = 1
            while await self._user_repo.get_by_username(username) is not None:
                suffix += 1
                username = f"{base}{suffix}"

        await self._user_repo.ensure_default_roles()
        unique_role_names = list(dict.fromkeys(data.roles))
        roles = await self._user_repo.get_roles_by_names(unique_role_names)
        if len(roles) != len(unique_role_names):
            raise EntityNotFoundError(
                "Uno o más roles solicitados no existen en el sistema."
            )

        entity = UserEntity(
            username=username,
            email=email,
            nombre_completo=data.nombre_completo.strip(),
            hashed_password=hash_password(data.password),
            activo=data.activo,
            roles=roles,
        )
        return await self._user_repo.create(entity)

    async def list_users(
        self,
        *,
        role: Optional[RoleName] = None,
        activo: Optional[bool] = None,
        search: Optional[str] = None,
    ) -> List[UserEntity]:
        return await self._user_repo.list_users(
            role=role,
            activo=activo,
            search=search,
        )

    async def update_user(
        self,
        user_id: int,
        data: UserUpdate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> UserEntity:
        existing = await self._user_repo.get_by_id(user_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        # Prevent administrator self-lockout
        if actor_user_id is not None and actor_user_id == user_id:
            if data.activo is False:
                raise BusinessRuleViolationError(
                    "No podés desactivar tu propia cuenta de Administrador."
                )
            if data.roles is not None and RoleName.ADMIN not in data.roles:
                raise BusinessRuleViolationError(
                    "No podés quitarte el rol Admin a vos mismo."
                )

        normalized_email: Optional[str] = None
        if data.email is not None:
            normalized_email = str(data.email).lower()
            other = await self._user_repo.get_by_email(normalized_email)
            if other is not None and other.id != user_id:
                raise EntityAlreadyExistsError(
                    f"El email '{normalized_email}' ya está en uso por otro usuario."
                )

        unique_roles: Optional[List[RoleName]] = None
        if data.roles is not None:
            await self._user_repo.ensure_default_roles()
            unique_roles = list(dict.fromkeys(data.roles))
            found_roles = await self._user_repo.get_roles_by_names(unique_roles)
            if len(found_roles) != len(unique_roles):
                raise EntityNotFoundError(
                    "Uno o más roles solicitados no existen en el sistema."
                )

        return await self._user_repo.update_user(
            user_id,
            nombre_completo=(
                data.nombre_completo.strip()
                if data.nombre_completo is not None
                else None
            ),
            email=normalized_email,
            activo=data.activo,
            role_names=unique_roles,
        )

    async def reset_user_password(
        self, user_id: int, new_password: str
    ) -> UserEntity:
        existing = await self._user_repo.get_by_id(user_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )
        return await self._user_repo.update_password(
            user_id, hash_password(new_password)
        )
