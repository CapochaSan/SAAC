from __future__ import annotations

from typing import List, Optional, Tuple

from app.core.exceptions import (
    BusinessRuleViolationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.domain.entities import EnrollmentEntity, PersonEntity
from app.domain.enums import EstadoPago, RolEvento
from app.domain.value_objects import DNI
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    PersonRepositoryInterface,
)
from app.schemas.enrollment import EnrollmentCreate


class EnrollmentService:
    """Use cases for registering and querying Event Enrollments (Inscripciones)."""

    def __init__(
        self,
        enrollment_repository: EnrollmentRepositoryInterface,
        event_repository: EventRepositoryInterface,
        person_repository: PersonRepositoryInterface,
    ) -> None:
        self._enrollment_repo = enrollment_repository
        self._event_repo = event_repository
        self._person_repo = person_repository

    async def create_enrollment(self, data: EnrollmentCreate) -> EnrollmentEntity:
        # 1. Verify event exists and is active
        event = await self._event_repo.get_by_id(data.evento_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={data.evento_id}."
            )
        if not event.activo:
            raise BusinessRuleViolationError(
                f"El evento '{event.nombre}' ({event.anio}) no está activo para inscripciones."
            )

        # 2. Resolve existing person or create a new one atomically
        if data.persona_id is not None:
            person = await self._person_repo.get_by_id(data.persona_id)
            if person is None:
                raise EntityNotFoundError(
                    f"No se encontró la persona con id={data.persona_id}."
                )
        else:
            assert data.persona is not None
            normalized_dni = DNI(data.persona.dni).value
            existing_person = await self._person_repo.get_by_dni(normalized_dni)
            if existing_person is not None:
                raise EntityAlreadyExistsError(
                    f"Ya existe una persona con DNI '{normalized_dni}' "
                    f"(id={existing_person.id}). Utilice 'persona_id' para inscribirla."
                )
            person = await self._person_repo.create(
                PersonEntity(
                    dni=normalized_dni,
                    nombre_completo=data.persona.nombre_completo.strip(),
                    fecha_nacimiento=data.persona.fecha_nacimiento,
                    sexo=data.persona.sexo,
                    direccion=(
                        data.persona.direccion.strip()
                        if data.persona.direccion
                        else None
                    ),
                    tutor_nombre=(
                        data.persona.tutor_nombre.strip()
                        if data.persona.tutor_nombre
                        else None
                    ),
                    tutor_telefono=(
                        data.persona.tutor_telefono.strip()
                        if data.persona.tutor_telefono
                        else None
                    ),
                )
            )

        assert person.id is not None

        # 3. Prevent duplicate enrollment for the same person in the same event
        existing_enrollment = await self._enrollment_repo.get_by_event_and_person(
            evento_id=data.evento_id,
            persona_id=person.id,
        )
        if existing_enrollment is not None:
            raise EntityAlreadyExistsError(
                f"La persona '{person.nombre_completo}' (DNI {person.dni}) "
                f"ya se encuentra inscripta en el evento '{event.nombre}'."
            )

        # 4. Persist enrollment
        enrollment = EnrollmentEntity(
            evento_id=data.evento_id,
            persona_id=person.id,
            rol_evento=data.rol_evento,
            estado_pago=data.estado_pago,
            va_colectivo_ida=data.va_colectivo_ida,
            va_colectivo_vuelta=data.va_colectivo_vuelta,
            obra_social=data.obra_social.strip() if data.obra_social else None,
            grupo_sanguineo=data.grupo_sanguineo,
            alergias_condiciones=(
                data.alergias_condiciones.strip()
                if data.alergias_condiciones
                else None
            ),
            restriccion_alimentaria=(
                data.restriccion_alimentaria.strip()
                if data.restriccion_alimentaria
                else None
            ),
        )
        return await self._enrollment_repo.create(enrollment)

    async def list_enrollments_by_event(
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
        event = await self._event_repo.get_by_id(evento_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={evento_id}."
            )

        return await self._enrollment_repo.list_by_event(
            evento_id,
            rol_evento=rol_evento,
            estado_pago=estado_pago,
            va_colectivo_ida=va_colectivo_ida,
            va_colectivo_vuelta=va_colectivo_vuelta,
            con_restriccion_alimentaria=con_restriccion_alimentaria,
            con_alergias=con_alergias,
            search=search,
            skip=skip,
            limit=limit,
        )
