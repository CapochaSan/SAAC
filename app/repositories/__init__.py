"""Repositories layer: abstract interfaces and SQLAlchemy async implementations."""

from app.models.medical import MedicalRecordModel
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    FinancialRepositoryInterface,
    MedicalRecordRepositoryInterface,
    PersonRepositoryInterface,
    UserRepositoryInterface,
)
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import SQLAlchemyEventRepository
from app.repositories.sqlalchemy.financial_repository import (
    SQLAlchemyFinancialRepository,
)
from app.repositories.sqlalchemy.medical_repository import (
    SQLAlchemyMedicalRecordRepository,
)
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    OfferingAssignmentModel,
    OfferingFundModel,
    PaymentModel,
    PersonModel,
    RoleModel,
    SalesCreditModel,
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
    "FinancialRepositoryInterface",
    "MedicalRecordModel",
    "MedicalRecordRepositoryInterface",
    "OfferingAssignmentModel",
    "OfferingFundModel",
    "PaymentModel",
    "PersonModel",
    "PersonRepositoryInterface",
    "RoleModel",
    "SQLAlchemyEnrollmentRepository",
    "SQLAlchemyEventRepository",
    "SQLAlchemyFinancialRepository",
    "SQLAlchemyMedicalRecordRepository",
    "SQLAlchemyPersonRepository",
    "SQLAlchemyUserRepository",
    "SalesCreditModel",
    "UserModel",
    "UserRepositoryInterface",
    "user_roles_table",
]
