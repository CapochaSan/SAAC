"""Repositories layer: abstract interfaces and SQLAlchemy async implementations."""

from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    PersonRepositoryInterface,
    UserRepositoryInterface,
)
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import SQLAlchemyEventRepository
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    PersonModel,
    RoleModel,
    UserModel,
    user_roles_table,
)
from app.repositories.sqlalchemy.person_repository import SQLAlchemyPersonRepository
from app.repositories.sqlalchemy.user_repository import SQLAlchemyUserRepository

__all__ = [
    "EnrollmentModel",
    "EnrollmentRepositoryInterface",
    "EventModel",
    "EventRepositoryInterface",
    "PersonModel",
    "PersonRepositoryInterface",
    "RoleModel",
    "SQLAlchemyEnrollmentRepository",
    "SQLAlchemyEventRepository",
    "SQLAlchemyPersonRepository",
    "SQLAlchemyUserRepository",
    "UserModel",
    "UserRepositoryInterface",
    "user_roles_table",
]
