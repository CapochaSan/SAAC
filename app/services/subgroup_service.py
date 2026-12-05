from __future__ import annotations

import unicodedata
from collections import defaultdict
from typing import Dict, List, Optional, Sequence, Set

from app.core.exceptions import (
    BusinessRuleViolationError,
    EntityNotFoundError,
)
from app.domain.entities import (
    EnrollmentEntity,
    GroupAssignmentEntity,
    GroupMemberEntity,
    InsuranceRosterEntity,
    InsuranceRosterRowEntity,
    SubgroupSummaryEntity,
    TransportLogisticsEntity,
    TransportParticipantEntity,
)
from app.domain.enums import Sexo, TipoGrupo
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    LogisticsRepositoryInterface,
    SubgroupRepositoryInterface,
)
from app.schemas.logistics import TransportLogisticsUpdate
from app.schemas.subgroups import SubgroupAssignmentItem


def alphabetical_sort_key(text: str) -> str:
    """Accent-insensitive, case-insensitive sort key for Spanish rosters."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    stripped = "".join(
        ch for ch in decomposed if not unicodedata.combining(ch)
    )
    return stripped.strip().lower()


def validate_room_assignment_rules(
    *,
    nombre_habitacion: str,
    existing_occupant_sexes: Dict[int, Sexo],
    incoming_participant_sexes: Dict[int, Sexo],
    existing_sexo_permitido: Optional[Sexo] = None,
    requested_sexo_permitido: Optional[Sexo] = None,
    existing_cupo_maximo: Optional[int] = None,
    requested_cupo_maximo: Optional[int] = None,
) -> Tuple[Sexo, Optional[int]]:
    """Strictly enforce RF-4.2 room sex segregation and max bed capacity.

    Returns ``(resolved_sexo_permitido, resolved_cupo_maximo)``.
    Raises ``BusinessRuleViolationError`` if sexes would mix or capacity is exceeded.
    """
    # 1. Determine allowed sex without permitting any mix (M/F/O)
    sexes_present: Set[Sexo] = set()
    if existing_sexo_permitido is not None:
        sexes_present.add(existing_sexo_permitido)
    if requested_sexo_permitido is not None:
        sexes_present.add(requested_sexo_permitido)
    sexes_present.update(existing_occupant_sexes.values())
    sexes_present.update(incoming_participant_sexes.values())

    if len(sexes_present) > 1:
        sexes_list = ", ".join(sorted(s.value for s in sexes_present))
        raise BusinessRuleViolationError(
            f"Regla de segregación violada en la habitación '{nombre_habitacion}': "
            f"no se permite mezclar participantes de distinto sexo ({sexes_list})."
        )

    resolved_sexo = next(iter(sexes_present))

    # 2. Enforce max bed capacity across existing + newly added unique occupants
    resolved_cupo = (
        requested_cupo_maximo
        if requested_cupo_maximo is not None
        else existing_cupo_maximo
    )
    resulting_occupants: Set[int] = set(existing_occupant_sexes.keys()) | set(
        incoming_participant_sexes.keys()
    )
    if resolved_cupo is not None and len(resulting_occupants) > resolved_cupo:
        raise BusinessRuleViolationError(
            f"Cupo máximo excedido en la habitación '{nombre_habitacion}': "
            f"capacidad máxima {resolved_cupo} camas, "
            f"total resultante {len(resulting_occupants)} participantes."
        )

    return resolved_sexo, resolved_cupo


# Keep Tuple imported for type annotation clarity in Python 3.8+
from typing import Tuple  # noqa: E402


class SubgroupService:
    """Use cases for multidimensional subgroups (RF-4.x) and transport/insurance logistics (RF-5.x)."""

    def __init__(
        self,
        subgroup_repository: SubgroupRepositoryInterface,
        logistics_repository: LogisticsRepositoryInterface,
        enrollment_repository: EnrollmentRepositoryInterface,
        event_repository: EventRepositoryInterface,
    ) -> None:
        self._subgroup_repo = subgroup_repository
        self._logistics_repo = logistics_repository
        self._enrollment_repo = enrollment_repository
        self._event_repo = event_repository

    async def assign_subgroups(
        self,
        event_id: int,
        items: Sequence[SubgroupAssignmentItem],
    ) -> List[GroupAssignmentEntity]:
        """Atomically assign one or many participants to subgroups with strict room checks."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        if not items:
            raise BusinessRuleViolationError(
                "Debe indicar al menos una asignación de sub-grupo."
            )

        # Serialize room/team writes on PostgreSQL inside this ACID transaction
        await self._subgroup_repo.lock_event_for_update(event_id)

        # Fetch and validate all target inscriptions belong to this event
        unique_ids = list(dict.fromkeys(item.inscripcion_id for item in items))
        enrollments = await self._subgroup_repo.get_event_enrollments_by_ids(
            event_id, unique_ids
        )
        enrollment_by_id: Dict[int, EnrollmentEntity] = {
            enr.id: enr for enr in enrollments if enr.id is not None
        }
        missing_ids = [
            insc_id
            for insc_id in unique_ids
            if insc_id not in enrollment_by_id
        ]
        if missing_ids:
            raise EntityNotFoundError(
                f"Las siguientes inscripciones no existen en el evento id={event_id}: {missing_ids}."
            )

        # Pre-validate all HABITACION assignments grouped by room name
        room_batches: Dict[str, List[SubgroupAssignmentItem]] = defaultdict(
            list
        )
        for item in items:
            if (
                item.es_capitan
                and item.tipo_grupo != TipoGrupo.EQUIPO_COMPETICION
            ):
                raise BusinessRuleViolationError(
                    "Solo se puede asignar Capitán (es_capitan=True) en grupos de tipo EQUIPO_COMPETICION."
                )
            if item.tipo_grupo == TipoGrupo.HABITACION:
                room_batches[item.nombre_grupo].append(item)

        resolved_room_meta: Dict[str, Tuple[Sexo, Optional[int]]] = {}
        for room_name, room_items in room_batches.items():
            existing_rows = (
                await self._subgroup_repo.list_by_event_type_and_name(
                    event_id, TipoGrupo.HABITACION, room_name
                )
            )
            existing_sexes: Dict[int, Sexo] = {}
            existing_sexo_permitido: Optional[Sexo] = None
            existing_cupo: Optional[int] = None

            for existing_assign, existing_enr in existing_rows:
                if existing_enr.id is not None and existing_enr.persona is not None:
                    existing_sexes[existing_enr.id] = existing_enr.persona.sexo
                if (
                    existing_sexo_permitido is None
                    and existing_assign.sexo_permitido is not None
                ):
                    existing_sexo_permitido = existing_assign.sexo_permitido
                if (
                    existing_cupo is None
                    and existing_assign.cupo_maximo is not None
                ):
                    existing_cupo = existing_assign.cupo_maximo

            incoming_sexes: Dict[int, Sexo] = {}
            requested_sexo: Optional[Sexo] = None
            requested_cupo: Optional[int] = None

            for room_item in room_items:
                enr = enrollment_by_id[room_item.inscripcion_id]
                assert enr.persona is not None
                incoming_sexes[room_item.inscripcion_id] = enr.persona.sexo

                if room_item.sexo_permitido is not None:
                    if (
                        requested_sexo is not None
                        and requested_sexo != room_item.sexo_permitido
                    ):
                        raise BusinessRuleViolationError(
                            f"Conflicto de sexo_permitido en la habitación '{room_name}'."
                        )
                    requested_sexo = room_item.sexo_permitido
                if room_item.cupo_maximo is not None:
                    requested_cupo = room_item.cupo_maximo

            resolved_room_meta[room_name] = validate_room_assignment_rules(
                nombre_habitacion=room_name,
                existing_occupant_sexes=existing_sexes,
                incoming_participant_sexes=incoming_sexes,
                existing_sexo_permitido=existing_sexo_permitido,
                requested_sexo_permitido=requested_sexo,
                existing_cupo_maximo=existing_cupo,
                requested_cupo_maximo=requested_cupo,
            )

        # Preserve existing team color when moving/assigning without explicit color
        team_color_cache: Dict[str, Optional[str]] = {}

        # Persist all validated assignments
        saved: List[GroupAssignmentEntity] = []
        for item in items:
            sexo_permitido = item.sexo_permitido
            cupo_maximo = item.cupo_maximo
            resolved_color = item.color.strip() if item.color else None
            if item.tipo_grupo == TipoGrupo.HABITACION:
                sexo_permitido, cupo_maximo = resolved_room_meta[
                    item.nombre_grupo
                ]
            elif (
                item.tipo_grupo == TipoGrupo.EQUIPO_COMPETICION
                and resolved_color is None
            ):
                if item.nombre_grupo not in team_color_cache:
                    existing_team_rows = (
                        await self._subgroup_repo.list_by_event_type_and_name(
                            event_id,
                            TipoGrupo.EQUIPO_COMPETICION,
                            item.nombre_grupo,
                        )
                    )
                    team_color_cache[item.nombre_grupo] = next(
                        (
                            assign.color
                            for assign, _ in existing_team_rows
                            if assign.color
                        ),
                        None,
                    )
                resolved_color = team_color_cache[item.nombre_grupo]

            entity = GroupAssignmentEntity(
                evento_id=event_id,
                inscripcion_id=item.inscripcion_id,
                tipo_grupo=item.tipo_grupo,
                nombre_grupo=item.nombre_grupo,
                color=resolved_color,
                es_capitan=(
                    item.es_capitan
                    if item.tipo_grupo == TipoGrupo.EQUIPO_COMPETICION
                    else False
                ),
                cupo_maximo=cupo_maximo,
                sexo_permitido=sexo_permitido,
                profe_responsable_id=item.profe_responsable_id,
                notas=item.notas.strip() if item.notas else None,
            )
            saved.append(await self._subgroup_repo.upsert_assignment(entity))

        return saved

    async def unassign_subgroups(
        self,
        event_id: int,
        tipo_grupo: TipoGrupo,
        inscripcion_ids: Sequence[int],
    ) -> List[int]:
        """Atomically remove one or more participants from their group in a given dimension."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        unique_ids = list(dict.fromkeys(inscripcion_ids))
        if not unique_ids:
            raise BusinessRuleViolationError(
                "Debe indicar al menos un participante para quitar del grupo."
            )

        await self._subgroup_repo.lock_event_for_update(event_id)
        return await self._subgroup_repo.delete_assignments(
            event_id, tipo_grupo, unique_ids
        )

    async def list_subgroups_by_type(
        self, event_id: int, tipo_grupo: TipoGrupo
    ) -> List[SubgroupSummaryEntity]:
        """Return formed groups with member list, captains, capacity, and gender balance."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        rows = await self._subgroup_repo.list_by_event_and_type(
            event_id, tipo_grupo
        )
        grouped: Dict[str, List[Tuple[GroupAssignmentEntity, EnrollmentEntity]]] = (
            defaultdict(list)
        )
        for assignment, enrollment in rows:
            grouped[assignment.nombre_grupo].append((assignment, enrollment))

        summaries: List[SubgroupSummaryEntity] = []
        for nombre_grupo in sorted(grouped.keys(), key=alphabetical_sort_key):
            group_rows = grouped[nombre_grupo]
            members: List[GroupMemberEntity] = []
            capitanes: List[str] = []
            count_m = 0
            count_f = 0
            count_o = 0
            color: Optional[str] = None
            cupo_maximo: Optional[int] = None
            sexo_permitido: Optional[Sexo] = None
            profe_responsable_id: Optional[int] = None

            for assignment, enrollment in group_rows:
                assert assignment.id is not None
                assert enrollment.id is not None
                assert enrollment.persona is not None
                person = enrollment.persona

                if color is None and assignment.color is not None:
                    color = assignment.color
                if cupo_maximo is None and assignment.cupo_maximo is not None:
                    cupo_maximo = assignment.cupo_maximo
                if (
                    sexo_permitido is None
                    and assignment.sexo_permitido is not None
                ):
                    sexo_permitido = assignment.sexo_permitido
                if (
                    profe_responsable_id is None
                    and assignment.profe_responsable_id is not None
                ):
                    profe_responsable_id = assignment.profe_responsable_id

                if person.sexo == Sexo.MASCULINO:
                    count_m += 1
                elif person.sexo == Sexo.FEMENINO:
                    count_f += 1
                else:
                    count_o += 1

                if assignment.es_capitan:
                    capitanes.append(person.nombre_completo)

                members.append(
                    GroupMemberEntity(
                        asignacion_id=assignment.id,
                        inscripcion_id=enrollment.id,
                        persona_id=enrollment.persona_id,
                        dni=person.dni,
                        nombre_completo=person.nombre_completo,
                        sexo=person.sexo,
                        edad=person.age_on(event.fecha_inicio),
                        rol_evento=enrollment.rol_evento,
                        es_capitan=assignment.es_capitan,
                        notas=assignment.notas,
                    )
                )

            members.sort(
                key=lambda m: (
                    not m.es_capitan,
                    alphabetical_sort_key(m.nombre_completo),
                )
            )
            total = len(members)
            lugares_disponibles = (
                max(0, cupo_maximo - total)
                if cupo_maximo is not None
                else None
            )

            summaries.append(
                SubgroupSummaryEntity(
                    tipo_grupo=tipo_grupo,
                    nombre_grupo=nombre_grupo,
                    color=color,
                    total_integrantes=total,
                    cantidad_masculino=count_m,
                    cantidad_femenino=count_f,
                    cantidad_otro=count_o,
                    cupo_maximo=cupo_maximo,
                    lugares_disponibles=lugares_disponibles,
                    sexo_permitido=sexo_permitido,
                    profe_responsable_id=profe_responsable_id,
                    capitanes=capitanes,
                    integrantes=members,
                )
            )

        return summaries

    async def rename_team(
        self,
        event_id: int,
        team_id: str,
        nuevo_nombre: str,
        *,
        tipo_grupo: TipoGrupo = TipoGrupo.EQUIPO_COMPETICION,
        color: Optional[str] = None,
    ) -> Tuple[str, str, int, Optional[str]]:
        """Rename and/or recolor any subgroup (Team, Room, Devotional, Service) in an Event."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        cleaned_new = nuevo_nombre.strip()
        if len(cleaned_new) < 2:
            raise BusinessRuleViolationError(
                "El nuevo nombre del grupo debe tener al menos 2 caracteres."
            )
        await self._subgroup_repo.lock_event_for_update(event_id)
        old_name, updated_count, resolved_color = await self._subgroup_repo.rename_team(
            evento_id=event_id,
            team_identifier=team_id,
            nuevo_nombre=cleaned_new,
            tipo_grupo=tipo_grupo,
            color=color,
        )
        return old_name, cleaned_new, updated_count, resolved_color

    async def update_transport(
        self,
        inscription_id: int,
        data: TransportLogisticsUpdate,
    ) -> TransportLogisticsEntity:
        """Update individual bus transport confirmation (Ida / Vuelta) and check-in flags."""
        enrollment = await self._enrollment_repo.get_by_id(inscription_id)
        if enrollment is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={inscription_id}."
            )
        assert enrollment.id is not None

        if data.check_in_ida and not data.viaja_ida:
            raise BusinessRuleViolationError(
                "No se puede confirmar check-in de IDA si viaja_ida es False."
            )
        if data.check_in_vuelta and not data.viaja_vuelta:
            raise BusinessRuleViolationError(
                "No se puede confirmar check-in de VUELTA si viaja_vuelta es False."
            )

        entity = TransportLogisticsEntity(
            inscripcion_id=enrollment.id,
            evento_id=enrollment.evento_id,
            viaja_ida=data.viaja_ida,
            viaja_vuelta=data.viaja_vuelta,
            check_in_ida=data.check_in_ida,
            check_in_vuelta=data.check_in_vuelta,
            observaciones=(
                data.observaciones.strip() if data.observaciones else None
            ),
        )
        return await self._logistics_repo.upsert_transport(entity)

    async def get_transport_roster(
        self, event_id: int
    ) -> List[TransportParticipantEntity]:
        """Return alphabetically sorted bus transport list for an Event."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        rows = await self._logistics_repo.list_event_enrollments_with_transport(
            event_id
        )
        participants: List[TransportParticipantEntity] = []
        for enrollment, transport in rows:
            assert enrollment.id is not None
            assert enrollment.persona is not None
            person = enrollment.persona
            viaja_ida = bool(enrollment.va_colectivo_ida)
            viaja_vuelta = bool(enrollment.va_colectivo_vuelta)
            participants.append(
                TransportParticipantEntity(
                    inscripcion_id=enrollment.id,
                    persona_id=enrollment.persona_id,
                    nombre_completo=person.nombre_completo,
                    dni=person.dni,
                    rol_evento=enrollment.rol_evento,
                    viaja_ida=viaja_ida,
                    viaja_vuelta=viaja_vuelta,
                    check_in_ida=(
                        bool(transport.check_in_ida)
                        if (transport is not None and viaja_ida)
                        else False
                    ),
                    check_in_vuelta=(
                        bool(transport.check_in_vuelta)
                        if (transport is not None and viaja_vuelta)
                        else False
                    ),
                    tutor_nombre=person.tutor_nombre,
                    tutor_telefono=person.tutor_telefono,
                    observaciones=(
                        transport.observaciones if transport is not None else None
                    ),
                )
            )

        participants.sort(
            key=lambda p: alphabetical_sort_key(p.nombre_completo)
        )
        return participants

    async def get_insurance_roster(
        self, event_id: int
    ) -> InsuranceRosterEntity:
        """Generate the Insurance Roster (Planilla para el Seguro - RF-5.2, CU-04).

        Strictly ordered alphabetically by Apellido y Nombre with sequential N° Orden,
        DNI, Fecha de Nacimiento, and Edad calculated at the event start date.
        """
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        assert event.id is not None

        rows = await self._logistics_repo.list_event_enrollments_with_transport(
            event.id
        )
        enrollments = [
            enrollment
            for enrollment, _ in rows
            if enrollment.persona is not None
        ]
        enrollments.sort(
            key=lambda e: (
                alphabetical_sort_key(e.persona.nombre_completo),  # type: ignore[union-attr]
                e.persona.dni,  # type: ignore[union-attr]
            )
        )

        roster_rows: List[InsuranceRosterRowEntity] = []
        for idx, enrollment in enumerate(enrollments, start=1):
            assert enrollment.persona is not None
            person = enrollment.persona
            roster_rows.append(
                InsuranceRosterRowEntity(
                    numero_orden=idx,
                    apellido_nombre=person.nombre_completo,
                    dni=person.dni,
                    fecha_nacimiento=person.fecha_nacimiento,
                    edad=person.age_on(event.fecha_inicio),
                )
            )

        return InsuranceRosterEntity(
            evento_id=event.id,
            evento_nombre=event.nombre,
            fecha_inicio=event.fecha_inicio,
            fecha_fin=event.fecha_fin,
            total_asegurados=len(roster_rows),
            filas=roster_rows,
        )
