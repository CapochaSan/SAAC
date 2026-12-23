from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    ExpenseTransactionEntity,
    GroupAssignmentEntity,
    MedicalRecordEntity,
    OfferingAssignmentEntity,
    OfferingFundEntity,
    PaymentEntity,
    PersonEntity,
    RoleEntity,
    SalesCreditEntity,
    TransportLogisticsEntity,
    UserEntity,
)
from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    EventStatus,
    ExpenseCategory,
    GrupoSanguineo,
    RolEvento,
    RoleName,
    TipoGrupo,
)


class UserRepositoryInterface(ABC):
    """Port for User & RBAC Role persistence."""

    @abstractmethod
    async def get_by_id(self, user_id: int) -> Optional[UserEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_username(self, username: str) -> Optional[UserEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_email(self, email: str) -> Optional[UserEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_google_sub(self, google_sub: str) -> Optional[UserEntity]:
        raise NotImplementedError

    @abstractmethod
    async def update_google_profile(
        self,
        user_id: int,
        *,
        nombre_completo: Optional[str] = None,
        avatar_url: Optional[str] = None,
        google_sub: Optional[str] = None,
    ) -> UserEntity:
        raise NotImplementedError

    @abstractmethod
    async def create(self, user: UserEntity) -> UserEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_users(
        self,
        *,
        role: Optional[RoleName] = None,
        activo: Optional[bool] = None,
        search: Optional[str] = None,
    ) -> List[UserEntity]:
        raise NotImplementedError

    @abstractmethod
    async def update_user(
        self,
        user_id: int,
        *,
        nombre_completo: Optional[str] = None,
        email: Optional[str] = None,
        activo: Optional[bool] = None,
        role_names: Optional[Sequence[RoleName]] = None,
    ) -> UserEntity:
        raise NotImplementedError

    @abstractmethod
    async def update_password(
        self, user_id: int, hashed_password: str
    ) -> UserEntity:
        raise NotImplementedError

    @abstractmethod
    async def delete_user(self, user_id: int) -> None:
        raise NotImplementedError

    @abstractmethod
    async def get_roles_by_names(
        self, role_names: Sequence[RoleName]
    ) -> List[RoleEntity]:
        raise NotImplementedError

    @abstractmethod
    async def ensure_default_roles(self) -> List[RoleEntity]:
        raise NotImplementedError


class EventRepositoryInterface(ABC):
    """Port for Camp / Event persistence."""

    @abstractmethod
    async def create(self, event: EventEntity) -> EventEntity:
        raise NotImplementedError

    @abstractmethod
    async def get_by_id(self, event_id: int) -> Optional[EventEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_name_and_year(
        self, nombre: str, anio: int
    ) -> Optional[EventEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_latest_active(self) -> Optional[EventEntity]:
        raise NotImplementedError

    @abstractmethod
    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        raise NotImplementedError

    @abstractmethod
    async def list_events_for_user(
        self,
        user_id: int,
        is_super_admin: bool,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        status: Optional[EventStatus] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        raise NotImplementedError

    @abstractmethod
    async def update_event(
        self,
        event_id: int,
        *,
        nombre: Optional[str] = None,
        anio: Optional[int] = None,
        ubicacion: Optional[str] = None,
        costo_base: Optional[Decimal] = None,
        costo_profe: Optional[Decimal] = None,
        fecha_inicio: Optional[Any] = None,
        fecha_fin: Optional[Any] = None,
    ) -> EventEntity:
        raise NotImplementedError

    @abstractmethod
    async def update_status(
        self, event_id: int, status: EventStatus
    ) -> EventEntity:
        raise NotImplementedError

    @abstractmethod
    async def delete_event(self, event_id: int) -> bool:
        raise NotImplementedError

    @abstractmethod
    async def assign_user_event_role(
        self,
        *,
        user_id: int,
        evento_id: int,
        rol: RoleName,
        es_creador: bool = False,
        invitado_por_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def get_user_event_role(
        self, evento_id: int, user_id: int
    ) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    async def remove_user_event_role(
        self, evento_id: int, user_id: int
    ) -> bool:
        raise NotImplementedError

    @abstractmethod
    async def upsert_invitation(
        self,
        *,
        evento_id: int,
        email: str,
        rol: RoleName,
        estado: str,
        invitado_por_id: Optional[int] = None,
        accepted_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def list_collaborators_and_invitations(
        self, evento_id: int
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        raise NotImplementedError

    @abstractmethod
    async def revoke_invitation(
        self, evento_id: int, invitation_id: int
    ) -> bool:
        raise NotImplementedError

    @abstractmethod
    async def claim_pending_invitations_for_user(
        self, user_id: int, email: str
    ) -> int:
        raise NotImplementedError


class PersonRepositoryInterface(ABC):
    """Port for Person persistence."""

    @abstractmethod
    async def create(self, person: PersonEntity) -> PersonEntity:
        raise NotImplementedError

    @abstractmethod
    async def update(self, person: PersonEntity) -> PersonEntity:
        raise NotImplementedError

    @abstractmethod
    async def get_by_id(self, person_id: int) -> Optional[PersonEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_dni(self, dni: str) -> Optional[PersonEntity]:
        raise NotImplementedError

    @abstractmethod
    async def list_persons(
        self,
        *,
        search: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[PersonEntity]:
        raise NotImplementedError


class EnrollmentRepositoryInterface(ABC):
    """Port for Event Enrollment (Inscripción) persistence."""

    @abstractmethod
    async def create(self, enrollment: EnrollmentEntity) -> EnrollmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def get_by_id(self, enrollment_id: int) -> Optional[EnrollmentEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_by_event_and_person(
        self, evento_id: int, persona_id: int
    ) -> Optional[EnrollmentEntity]:
        raise NotImplementedError

    @abstractmethod
    async def list_by_event(
        self,
        evento_id: int,
        *,
        rol_evento: Optional[RolEvento] = None,
        estado_pago: Optional[EstadoPago] = None,
        va_colectivo_ida: Optional[bool] = None,
        va_colectivo_vuelta: Optional[bool] = None,
        con_restriccion_alimentaria: Optional[bool] = None,
        con_alergias: Optional[bool] = None,
        search: Optional[str] = None,
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[EnrollmentEntity], int]:
        raise NotImplementedError

    @abstractmethod
    async def update_payment_status(
        self, enrollment_id: int, estado_pago: EstadoPago
    ) -> EnrollmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def update_tariff_override(
        self,
        enrollment_id: int,
        *,
        tarifa_asignada: Decimal,
        motivo: str,
        override_por_id: Optional[int],
        override_at: datetime,
        estado_pago: EstadoPago,
    ) -> EnrollmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def update_medical_sync_and_status(
        self,
        enrollment_id: int,
        *,
        estado_inscripcion: Optional[EstadoInscripcion] = None,
        va_colectivo_ida: Optional[bool] = None,
        va_colectivo_vuelta: Optional[bool] = None,
        obra_social: Optional[str] = None,
        grupo_sanguineo: Optional[GrupoSanguineo] = None,
        alergias_condiciones: Optional[str] = None,
        restriccion_alimentaria: Optional[str] = None,
    ) -> EnrollmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def update_enrollment_details(
        self,
        enrollment_id: int,
        *,
        rol_evento: Optional[RolEvento] = None,
        estado_inscripcion: Optional[EstadoInscripcion] = None,
        va_colectivo_ida: Optional[bool] = None,
        va_colectivo_vuelta: Optional[bool] = None,
    ) -> EnrollmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def delete(self, enrollment_id: int) -> bool:
        raise NotImplementedError


class FinancialRepositoryInterface(ABC):
    """Port for financial movements, offering pool, and aggregations."""

    @abstractmethod
    async def create_payment(self, payment: PaymentEntity) -> PaymentEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_payments_by_inscription(
        self, inscripcion_id: int
    ) -> List[PaymentEntity]:
        raise NotImplementedError

    @abstractmethod
    async def create_sales_credit(
        self, credit: SalesCreditEntity
    ) -> SalesCreditEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_sales_credits_by_inscription(
        self, inscripcion_id: int
    ) -> List[SalesCreditEntity]:
        raise NotImplementedError

    @abstractmethod
    async def create_offering_fund(
        self, fund: OfferingFundEntity
    ) -> OfferingFundEntity:
        raise NotImplementedError

    @abstractmethod
    async def get_offering_fund_by_id(
        self, fund_id: int
    ) -> Optional[OfferingFundEntity]:
        raise NotImplementedError

    @abstractmethod
    async def create_offering_assignment(
        self, assignment: OfferingAssignmentEntity
    ) -> OfferingAssignmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_offering_assignments_by_inscription(
        self, inscripcion_id: int
    ) -> List[OfferingAssignmentEntity]:
        raise NotImplementedError

    @abstractmethod
    async def get_inscription_totals(
        self, inscripcion_id: int
    ) -> Tuple[Decimal, Decimal, Decimal]:
        """Return ``(pagos_directos, credito_ventas, subsidio_ofrendas)``."""
        raise NotImplementedError

    @abstractmethod
    async def get_event_offering_pool_balances(
        self, evento_id: int, *, lock_for_update: bool = False
    ) -> Tuple[Decimal, Decimal]:
        """Return ``(total_pozo, total_asignado)`` for an event's offering pool."""
        raise NotImplementedError

    @abstractmethod
    async def get_event_financial_aggregates(
        self, evento_id: int
    ) -> Dict[str, Any]:
        """Return consolidated SQL aggregates for an event's financial dashboard."""
        raise NotImplementedError

    @abstractmethod
    async def create_expense(
        self, expense: ExpenseTransactionEntity
    ) -> ExpenseTransactionEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_expenses_by_event(
        self,
        evento_id: int,
        *,
        category: Optional[ExpenseCategory] = None,
    ) -> List[ExpenseTransactionEntity]:
        raise NotImplementedError

    @abstractmethod
    async def delete_expense(self, evento_id: int, expense_id: int) -> bool:
        raise NotImplementedError

    @abstractmethod
    async def list_event_pending_balances(
        self, evento_id: int
    ) -> List[Dict[str, Any]]:
        """Return per-enrollment accredited totals for pending balance analytics."""
        raise NotImplementedError


class MedicalRecordRepositoryInterface(ABC):
    """Port for participant Medical Records (Ficha Médica) persistence."""

    @abstractmethod
    async def get_by_persona_id(
        self, persona_id: int
    ) -> Optional[MedicalRecordEntity]:
        raise NotImplementedError

    @abstractmethod
    async def upsert_for_persona(
        self, record: MedicalRecordEntity
    ) -> MedicalRecordEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_event_enrollments_with_medical_records(
        self, evento_id: int
    ) -> List[Tuple[EnrollmentEntity, Optional[MedicalRecordEntity]]]:
        """Return all event enrollments paired with their Person's MedicalRecord."""
        raise NotImplementedError


class SubgroupRepositoryInterface(ABC):
    """Port for multidimensional subgroup assignments (AsignacionGrupo)."""

    @abstractmethod
    async def lock_event_for_update(self, evento_id: int) -> None:
        """Acquire a PostgreSQL row lock on the event to serialize room/group writes."""
        raise NotImplementedError

    @abstractmethod
    async def get_event_enrollments_by_ids(
        self, evento_id: int, inscripcion_ids: Sequence[int]
    ) -> List[EnrollmentEntity]:
        raise NotImplementedError

    @abstractmethod
    async def list_by_event_and_type(
        self, evento_id: int, tipo_grupo: TipoGrupo
    ) -> List[Tuple[GroupAssignmentEntity, EnrollmentEntity]]:
        raise NotImplementedError

    @abstractmethod
    async def list_by_event_type_and_name(
        self, evento_id: int, tipo_grupo: TipoGrupo, nombre_grupo: str
    ) -> List[Tuple[GroupAssignmentEntity, EnrollmentEntity]]:
        raise NotImplementedError

    @abstractmethod
    async def upsert_assignment(
        self, assignment: GroupAssignmentEntity
    ) -> GroupAssignmentEntity:
        raise NotImplementedError

    @abstractmethod
    async def delete_assignments(
        self,
        evento_id: int,
        tipo_grupo: TipoGrupo,
        inscripcion_ids: Sequence[int],
    ) -> List[int]:
        """Remove assignments for the given inscriptions in one dimension and return removed IDs."""
        raise NotImplementedError

    @abstractmethod
    async def rename_team(
        self,
        evento_id: int,
        team_identifier: str,
        nuevo_nombre: str,
        *,
        tipo_grupo: TipoGrupo = TipoGrupo.EQUIPO_COMPETICION,
        color: Optional[str] = None,
    ) -> Tuple[str, int, Optional[str]]:
        """Rename/recolor any subgroup and return ``(old_name, updated_rows, color)``."""
        raise NotImplementedError


class LogisticsRepositoryInterface(ABC):
    """Port for bus transport logistics (LogisticaTransporte) and roster queries."""

    @abstractmethod
    async def get_transport_by_inscription(
        self, inscripcion_id: int
    ) -> Optional[TransportLogisticsEntity]:
        raise NotImplementedError

    @abstractmethod
    async def upsert_transport(
        self, transport: TransportLogisticsEntity
    ) -> TransportLogisticsEntity:
        raise NotImplementedError

    @abstractmethod
    async def list_event_enrollments_with_transport(
        self, evento_id: int
    ) -> List[Tuple[EnrollmentEntity, Optional[TransportLogisticsEntity]]]:
        raise NotImplementedError
