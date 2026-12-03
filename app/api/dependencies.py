from typing import Callable

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db_session
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.core.security import decode_access_token
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import SQLAlchemyEventRepository
from app.repositories.sqlalchemy.person_repository import SQLAlchemyPersonRepository
from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository
from app.services.auth_service import AuthService
from app.services.enrollment_service import EnrollmentService
from app.services.event_service import EventService
from app.services.person_service import PersonService

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_PREFIX}/auth/token"
)


def get_auth_service(
    session: AsyncSession = Depends(get_db_session),
) -> AuthService:
    return AuthService(SQLAlchemyUserRepository(session))


def get_event_service(
    session: AsyncSession = Depends(get_db_session),
) -> EventService:
    return EventService(SQLAlchemyEventRepository(session))


def get_person_service(
    session: AsyncSession = Depends(get_db_session),
) -> PersonService:
    return PersonService(SQLAlchemyPersonRepository(session))


def get_enrollment_service(
    session: AsyncSession = Depends(get_db_session),
) -> EnrollmentService:
    return EnrollmentService(
        enrollment_repository=SQLAlchemyEnrollmentRepository(session),
        event_repository=SQLAlchemyEventRepository(session),
        person_repository=SQLAlchemyPersonRepository(session),
    )


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    auth_service: AuthService = Depends(get_auth_service),
) -> UserEntity:
    """Decode the Bearer JWT and return the active UserEntity with its roles."""
    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError, TypeError) as exc:
        raise AuthenticationError("Identificador de usuario inválido en el token.") from exc

    return await auth_service.get_active_user_by_id(user_id)


def require_roles(*allowed_roles: RoleName) -> Callable:
    """RBAC dependency factory ensuring the user holds at least one allowed role."""

    async def _role_checker(
        current_user: UserEntity = Depends(get_current_user),
    ) -> UserEntity:
        if not current_user.has_any_role(allowed_roles):
            roles_str = ", ".join(role.value for role in allowed_roles)
            raise AuthorizationError(
                f"Permisos insuficientes. Se requiere alguno de los roles: {roles_str}."
            )
        return current_user

    return _role_checker
