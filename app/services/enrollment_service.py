from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional, Tuple

from app.core.exceptions import (
    BusinessRuleViolationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.domain.entities import EnrollmentEntity, PersonEntity
from app.domain.enums import EstadoInscripcion, EstadoPago, RolEvento
from app.domain.name_utils import compose_full_name, resolve_person_names
from app.domain.financial_rules import (
    ZERO,
    calculate_role_tariff,
    classify_payment_status,
)
from app.domain.value_objects import DNI, MoneyAmount
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    PersonRepositoryInterface,
)
from app.schemas.enrollment import EnrollmentCreate, EnrollmentUpdate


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

    async def create_enrollment(
        self,
        data: EnrollmentCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> EnrollmentEntity:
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
                    nombre_completo=(data.persona.nombre_completo or "").strip(),
                    apellido=data.persona.apellido,
                    nombre=data.persona.nombre,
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
                    telefono_personal=(
                        data.persona.telefono_personal.strip()
                        if data.persona.telefono_personal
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

        # 4. Compute assigned tariff according to ERS v1.0 role rules or audited override
        tarifa_override_motivo: Optional[str] = None
        tarifa_override_por_id: Optional[int] = None
        tarifa_override_at: Optional[datetime] = None

        if data.tarifa_asignada is not None:
            motivo = (data.tarifa_override_motivo or "").strip()
            if not motivo:
                raise BusinessRuleViolationError(
                    "Se requiere un motivo obligatorio para sobreescribir la tarifa manualmente."
                )
            tarifa_asignada: Decimal = MoneyAmount(data.tarifa_asignada).amount
            tarifa_override_motivo = motivo
            tarifa_override_por_id = actor_user_id
            tarifa_override_at = datetime.now(timezone.utc)
        else:
            tarifa_asignada = calculate_role_tariff(
                rol_evento=data.rol_evento,
                costo_base=event.costo_base,
                costo_profe=event.costo_profe,
            )

        initial_status = (
            data.estado_pago
            if data.estado_pago is not None
            else classify_payment_status(
                tarifa_asignada=tarifa_asignada,
                pagos_directos=ZERO,
                credito_ventas=ZERO,
                subsidio_ofrendas=ZERO,
            )
        )

        # 5. Persist enrollment
        enrollment = EnrollmentEntity(
            evento_id=data.evento_id,
            persona_id=person.id,
            rol_evento=data.rol_evento,
            estado_pago=initial_status,
            tarifa_asignada=tarifa_asignada,
            tarifa_override_motivo=tarifa_override_motivo,
            tarifa_override_por_id=tarifa_override_por_id,
            tarifa_override_at=tarifa_override_at,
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

    async def update_enrollment(
        self, enrollment_id: int, data: EnrollmentUpdate
    ) -> EnrollmentEntity:
        existing = await self._enrollment_repo.get_by_id(enrollment_id)
        if existing is None or existing.persona is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )

        person = existing.persona
        new_dni = person.dni
        if data.dni is not None:
            normalized_dni = DNI(data.dni).value
            if normalized_dni != person.dni:
                conflict = await self._person_repo.get_by_dni(normalized_dni)
                if conflict is not None and conflict.id != person.id:
                    raise EntityAlreadyExistsError(
                        f"Ya existe otra persona registrada con el DNI '{normalized_dni}'."
                    )
                new_dni = normalized_dni

        if data.apellido is not None or data.nombre is not None:
            next_ap = (
                data.apellido.strip()
                if data.apellido is not None
                else (person.apellido or "")
            )
            next_nom = (
                data.nombre.strip()
                if data.nombre is not None
                else (person.nombre or "")
            )
            next_full = compose_full_name(next_ap, next_nom, person.nombre_completo)
        elif data.nombre_completo is not None:
            next_ap, next_nom, next_full = resolve_person_names(
                data.nombre_completo.strip(), None, None
            )
        else:
            next_ap = person.apellido or ""
            next_nom = person.nombre or ""
            next_full = person.nombre_completo

        updated_person = PersonEntity(
            id=person.id,
            dni=new_dni,
            nombre_completo=next_full,
            apellido=next_ap,
            nombre=next_nom,
            fecha_nacimiento=(
                data.fecha_nacimiento
                if data.fecha_nacimiento is not None
                else person.fecha_nacimiento
            ),
            sexo=data.sexo if data.sexo is not None else person.sexo,
            direccion=(
                data.direccion.strip()
                if data.direccion is not None
                else person.direccion
            ),
            tutor_nombre=(
                data.tutor_nombre.strip()
                if data.tutor_nombre is not None
                else person.tutor_nombre
            ),
            tutor_telefono=(
                data.tutor_telefono.strip()
                if data.tutor_telefono is not None
                else person.tutor_telefono
            ),
            telefono_personal=(
                data.telefono_personal.strip()
                if getattr(data, "telefono_personal", None)
                else person.telefono_personal
            ),
        )
        await self._person_repo.update(updated_person)

        return await self._enrollment_repo.update_enrollment_details(
            enrollment_id,
            rol_evento=data.rol_evento,
            estado_inscripcion=data.estado_inscripcion,
            va_colectivo_ida=data.va_colectivo_ida,
            va_colectivo_vuelta=data.va_colectivo_vuelta,
        )

    async def set_attendance(
        self, enrollment_id: int, *, asiste: bool
    ) -> EnrollmentEntity:
        existing = await self._enrollment_repo.get_by_id(enrollment_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )
        next_status = (
            EstadoInscripcion.PENDIENTE
            if asiste
            else EstadoInscripcion.CANCELADA
        )
        return await self._enrollment_repo.update_enrollment_details(
            enrollment_id,
            estado_inscripcion=next_status,
        )

    async def delete_enrollment(self, enrollment_id: int) -> None:
        deleted = await self._enrollment_repo.delete(enrollment_id)
        if not deleted:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )
