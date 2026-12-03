from __future__ import annotations

from typing import Tuple

from app.core.config import settings
from app.core.exceptions import (
    AuthenticationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.domain.entities import UserEntity
from app.repositories.interfaces import UserRepositoryInterface
from app.schemas.auth import UserCreate


class AuthService:
    """Use cases for authentication, JWT issuance, and RBAC user management."""

    def __init__(self, user_repository: UserRepositoryInterface) -> None:
        self._user_repo = user_repository

    async def authenticate_and_issue_token(
        self, username: str, password: str
    ) -> Tuple[str, int, UserEntity]:
        """Validate credentials and generate a JWT access token."""
        user = await self._user_repo.get_by_username(username.strip())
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
        username = data.username.strip()
        email = str(data.email).lower()

        if await self._user_repo.get_by_username(username) is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un usuario con el username '{username}'."
            )
        if await self._user_repo.get_by_email(email) is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un usuario con el email '{email}'."
            )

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
