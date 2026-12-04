"""Repositories layer: abstract interfaces and SQLAlchemy async implementations."""

from app.models.logistics import TransportLogisticsModel
from app.models.medical import MedicalRecordModel
from app.models.subgroups import GroupAssignmentModel
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    FinancialRepositoryInterface,
    LogisticsRepositoryInterface,
    MedicalRecordRepositoryInterface,
    PersonRepositoryInterface,
    SubgroupRepositoryInterface,
    UserRepositoryInterface,
)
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
from app.repositories.sqlalchemy.subgroup_repository import (
    SQLAlchemySubgroupRepository,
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
    "GroupAssignmentModel",
    "LogisticsRepositoryInterface",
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
    "SQLAlchemyLogisticsRepository",
    "SQLAlchemyMedicalRecordRepository",
    "SQLAlchemyPersonRepository",
    "SQLAlchemySubgroupRepository",
    "SQLAlchemyUserRepository",
    "SalesCreditModel",
    "SubgroupRepositoryInterface",
    "TransportLogisticsModel",
    "UserModel",
    "UserRepositoryInterface",
    "user_roles_table",
]
