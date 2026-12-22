import hmac
from typing import Callable, Optional, Sequence

from fastapi import Depends, Header
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import settings
from app.core.database import AsyncSessionLocal, get_db_session
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.core.permissions import (
    FINANCIAL_ADMIN_ROLES,
    FINANCIAL_STATEMENT_ROLES,
    KITCHEN_REPORT_ROLES,
    MEDICAL_READ_ROLES,
    MEDICAL_WRITE_ROLES,
    OPERATIONAL_REPORTS_ROLES,
    SUBGROUP_LOGISTICS_ROLES,
    assert_user_has_any_role,
)
from app.core.security import decode_access_token
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.models.event_access import UserEventRoleModel
from app.repositories.sqlalchemy.models import EnrollmentModel, EventModel
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import SQLAlchemyEventRepository
from app.repositories.sqlalchemy.financial_repository import (
    SQLAlchemyFinancialRepository,
)
from app.repositories.sqlalchemy.logistics_repository import (
    SQLAlchemyLogisticsRepository,
)
from app.repositories.sqlalchemy.medical_repository import (
    SQLAlchemyMedicalRecordRepository,
)
from app.repositories.sqlalchemy.person_repository import SQLAlchemyPersonRepository
from app.repositories.sqlalchemy.subgroup_repository import (
    SQLAlchemySubgroupRepository,
)
from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository
from app.services.auth_service import AuthService
from app.services.enrollment_service import EnrollmentService
from app.services.event_service import EventService
from app.services.financial_service import FinancialService
from app.services.medical_service import MedicalService
from app.services.person_service import PersonService
from app.services.subgroup_service import SubgroupService

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_PREFIX}/auth/token"
)
oauth2_scheme_optional = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_PREFIX}/auth/token",
    auto_error=False,
)


def get_session_factory() -> async_sessionmaker:
    """Return the async session factory for background task workers (overridable in tests)."""
    return AsyncSessionLocal


def get_auth_service(
    session: AsyncSession = Depends(get_db_session),
) -> AuthService:
    return AuthService(
        user_repository=SQLAlchemyUserRepository(session),
        event_repository=SQLAlchemyEventRepository(session),
    )


def get_event_service(
    session: AsyncSession = Depends(get_db_session),
) -> EventService:
    return EventService(
        event_repository=SQLAlchemyEventRepository(session),
        user_repository=SQLAlchemyUserRepository(session),
    )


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


def get_financial_service(
    session: AsyncSession = Depends(get_db_session),
) -> FinancialService:
    return FinancialService(
        financial_repository=SQLAlchemyFinancialRepository(session),
        enrollment_repository=SQLAlchemyEnrollmentRepository(session),
        event_repository=SQLAlchemyEventRepository(session),
    )


def get_medical_service(
    session: AsyncSession = Depends(get_db_session),
) -> MedicalService:
    return MedicalService(
        medical_repository=SQLAlchemyMedicalRecordRepository(session),
        enrollment_repository=SQLAlchemyEnrollmentRepository(session),
        person_repository=SQLAlchemyPersonRepository(session),
        event_repository=SQLAlchemyEventRepository(session),
    )


def get_subgroup_service(
    session: AsyncSession = Depends(get_db_session),
) -> SubgroupService:
    return SubgroupService(
        subgroup_repository=SQLAlchemySubgroupRepository(session),
        logistics_repository=SQLAlchemyLogisticsRepository(session),
        enrollment_repository=SQLAlchemyEnrollmentRepository(session),
        event_repository=SQLAlchemyEventRepository(session),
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
        raise AuthenticationError(
            "Identificador de usuario inválido en el token."
        ) from exc

    return await auth_service.get_active_user_by_id(user_id)


def require_roles(
    *allowed_roles: RoleName,
    resource_name: str = "este recurso",
) -> Callable:
    """RBAC dependency factory ensuring the user holds at least one allowed role."""

    async def _role_checker(
        current_user: UserEntity = Depends(get_current_user),
    ) -> UserEntity:
        assert_user_has_any_role(
            current_user,
            allowed_roles,
            resource_name=resource_name,
        )
        return current_user

    return _role_checker


require_medical_read = require_roles(
    *MEDICAL_READ_ROLES, resource_name="fichas médicas y datos de salud"
)
require_medical_write = require_roles(
    *MEDICAL_WRITE_ROLES, resource_name="edición de fichas médicas"
)
require_kitchen_access = require_roles(
    *KITCHEN_REPORT_ROLES, resource_name="reporte consolidado de Cocina"
)
require_financial_admin = require_roles(
    *FINANCIAL_ADMIN_ROLES, resource_name="gestión financiera"
)
require_financial_statement = require_roles(
    *FINANCIAL_STATEMENT_ROLES, resource_name="cuentas corrientes"
)
require_subgroup_logistics = require_roles(
    *SUBGROUP_LOGISTICS_ROLES,
    resource_name="sub-grupos y logística de transporte",
)
require_operational_reports = require_roles(
    *OPERATIONAL_REPORTS_ROLES,
    resource_name="reportes operacionales y planilla de seguro",
)


async def assert_event_access_roles(
    session: AsyncSession,
    current_user: UserEntity,
    allowed_roles: Sequence[RoleName],
    *,
    event_id: Optional[int] = None,
    inscription_id: Optional[int] = None,
    resource_name: str = "este recurso",
) -> None:
    """Allow access if user holds an allowed global role OR an allowed role/creator status on the target Event."""
    if current_user.has_any_role(allowed_roles) or current_user.has_role(RoleName.ADMIN):
        return

    resolved_event_id = event_id
    if resolved_event_id is None and inscription_id is not None:
        resolved_event_id = (
            await session.execute(
                select(EnrollmentModel.evento_id).where(
                    EnrollmentModel.id == inscription_id
                )
            )
        ).scalar_one_or_none()

    if resolved_event_id is not None and current_user.id is not None:
        creado_por_id = (
            await session.execute(
                select(EventModel.creado_por_id).where(
                    EventModel.id == resolved_event_id
                )
            )
        ).scalar_one_or_none()
        if creado_por_id == current_user.id:
            return

        event_role_row = (
            await session.execute(
                select(
                    UserEventRoleModel.rol_evento_acceso,
                    UserEventRoleModel.es_creador,
                ).where(
                    UserEventRoleModel.evento_id == resolved_event_id,
                    UserEventRoleModel.user_id == current_user.id,
                )
            )
        ).one_or_none()
        if event_role_row is not None:
            role_str, es_creador = event_role_row
            if es_creador:
                return
            try:
                ev_role = RoleName(role_str)
                if ev_role == RoleName.ADMIN or ev_role in set(allowed_roles):
                    return
            except ValueError:
                pass

    allowed_str = ", ".join(r.value for r in allowed_roles)
    raise AuthorizationError(
        f"Acceso denegado a {resource_name}. Se requiere uno de los roles: {allowed_str}."
    )


async def require_sami_integration_access(
    x_ecosistema_key: Optional[str] = Header(
        default=None, alias="X-Ecosistema-Key"
    ),
    token: Optional[str] = Depends(oauth2_scheme_optional),
    auth_service: AuthService = Depends(get_auth_service),
) -> Optional[UserEntity]:
    """Allow access via valid X-Ecosistema-Key header or Bearer JWT with Admin (Administrador General) role."""
    if x_ecosistema_key is not None and x_ecosistema_key.strip():
        expected = settings.ECOSISTEMA_API_KEY.strip()
        if not expected or not hmac.compare_digest(
            x_ecosistema_key.strip(), expected
        ):
            raise AuthenticationError(
                "La clave de integración X-Ecosistema-Key no es válida."
            )
        return None

    if not token:
        raise AuthenticationError(
            "Se requiere header X-Ecosistema-Key o sesión Bearer de Administrador General."
        )

    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (KeyError, ValueError, TypeError) as exc:
        raise AuthenticationError(
            "Identificador de usuario inválido en el token."
        ) from exc

    user = await auth_service.get_active_user_by_id(user_id)
    if not user.has_role(RoleName.ADMIN):
        raise AuthorizationError(
            "Acceso denegado. Se requiere el rol Administrador General o X-Ecosistema-Key."
        )
    return user
