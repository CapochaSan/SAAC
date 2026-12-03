from __future__ import annotations

from abc import ABC, abstractmethod
from typing import List, Optional, Sequence, Tuple

from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    PersonEntity,
    RoleEntity,
    UserEntity,
)
from app.domain.enums import EstadoPago, RolEvento, RoleName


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
    async def create(self, user: UserEntity) -> UserEntity:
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
    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        raise NotImplementedError


class PersonRepositoryInterface(ABC):
    """Port for Person persistence."""

    @abstractmethod
    async def create(self, person: PersonEntity) -> PersonEntity:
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
