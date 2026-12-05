from __future__ import annotations

from typing import List, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import EntityAlreadyExistsError, EntityNotFoundError
from app.domain.entities import EnrollmentEntity, GroupAssignmentEntity
from app.domain.enums import TipoGrupo
from app.models.subgroups import GroupAssignmentModel
from app.repositories.interfaces import SubgroupRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    enrollment_model_to_entity,
    group_assignment_model_to_entity,
)
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    PersonModel,
)


class SQLAlchemySubgroupRepository(SubgroupRepositoryInterface):
    """Async SQLAlchemy implementation of SubgroupRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def lock_event_for_update(self, evento_id: int) -> None:
        bind = self._session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else ""
        if dialect_name != "sqlite":
            await self._session.execute(
                select(EventModel.id)
                .where(EventModel.id == evento_id)
                .with_for_update()
            )

    async def get_event_enrollments_by_ids(
        self, evento_id: int, inscripcion_ids: Sequence[int]
    ) -> List[EnrollmentEntity]:
        if not inscripcion_ids:
            return []
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(
                EnrollmentModel.evento_id == evento_id,
                EnrollmentModel.id.in_(list(inscripcion_ids)),
            )
        )
        result = await self._session.execute(stmt)
        return [
            enrollment_model_to_entity(row, include_persona=True)
            for row in result.scalars().all()
        ]

    async def list_by_event_and_type(
        self, evento_id: int, tipo_grupo: TipoGrupo
    ) -> List[Tuple[GroupAssignmentEntity, EnrollmentEntity]]:
        stmt = (
            select(GroupAssignmentModel, EnrollmentModel)
            .join(
                EnrollmentModel,
                GroupAssignmentModel.inscripcion_id == EnrollmentModel.id,
            )
            .join(PersonModel, EnrollmentModel.persona_id == PersonModel.id)
            .options(selectinload(EnrollmentModel.persona))
            .where(
                GroupAssignmentModel.evento_id == evento_id,
                GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
            )
            .order_by(
                GroupAssignmentModel.nombre_grupo.asc(),
                GroupAssignmentModel.es_capitan.desc(),
                PersonModel.nombre_completo.asc(),
            )
        )
        result = await self._session.execute(stmt)
        return [
            (
                group_assignment_model_to_entity(assignment_row),
                enrollment_model_to_entity(
                    enrollment_row, include_persona=True
                ),
            )
            for assignment_row, enrollment_row in result.all()
        ]

    async def list_by_event_type_and_name(
        self, evento_id: int, tipo_grupo: TipoGrupo, nombre_grupo: str
    ) -> List[Tuple[GroupAssignmentEntity, EnrollmentEntity]]:
        stmt = (
            select(GroupAssignmentModel, EnrollmentModel)
            .join(
                EnrollmentModel,
                GroupAssignmentModel.inscripcion_id == EnrollmentModel.id,
            )
            .options(selectinload(EnrollmentModel.persona))
            .where(
                GroupAssignmentModel.evento_id == evento_id,
                GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
                GroupAssignmentModel.nombre_grupo == nombre_grupo,
            )
        )
        result = await self._session.execute(stmt)
        return [
            (
                group_assignment_model_to_entity(assignment_row),
                enrollment_model_to_entity(
                    enrollment_row, include_persona=True
                ),
            )
            for assignment_row, enrollment_row in result.all()
        ]

    async def upsert_assignment(
        self, assignment: GroupAssignmentEntity
    ) -> GroupAssignmentEntity:
        stmt = select(GroupAssignmentModel).where(
            GroupAssignmentModel.inscripcion_id == assignment.inscripcion_id,
            GroupAssignmentModel.tipo_grupo == assignment.tipo_grupo.value,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()

        sexo_val = (
            assignment.sexo_permitido.value
            if assignment.sexo_permitido is not None
            else None
        )

        if model is None:
            model = GroupAssignmentModel(
                evento_id=assignment.evento_id,
                inscripcion_id=assignment.inscripcion_id,
                tipo_grupo=assignment.tipo_grupo.value,
                nombre_grupo=assignment.nombre_grupo,
                color=assignment.color,
                es_capitan=assignment.es_capitan,
                cupo_maximo=assignment.cupo_maximo,
                sexo_permitido=sexo_val,
                profe_responsable_id=assignment.profe_responsable_id,
                notas=assignment.notas,
            )
            self._session.add(model)
        else:
            group_changed = model.nombre_grupo != assignment.nombre_grupo
            model.nombre_grupo = assignment.nombre_grupo
            model.es_capitan = assignment.es_capitan
            if group_changed:
                model.color = assignment.color
                model.cupo_maximo = assignment.cupo_maximo
                model.sexo_permitido = sexo_val
            else:
                if assignment.color is not None:
                    model.color = assignment.color
                if assignment.cupo_maximo is not None:
                    model.cupo_maximo = assignment.cupo_maximo
                if sexo_val is not None:
                    model.sexo_permitido = sexo_val
            if assignment.profe_responsable_id is not None:
                model.profe_responsable_id = assignment.profe_responsable_id
            if assignment.notas is not None:
                model.notas = assignment.notas

        await self._session.flush()
        await self._session.refresh(model)
        return group_assignment_model_to_entity(model)

    async def delete_assignments(
        self,
        evento_id: int,
        tipo_grupo: TipoGrupo,
        inscripcion_ids: Sequence[int],
    ) -> List[int]:
        if not inscripcion_ids:
            return []
        stmt = select(GroupAssignmentModel).where(
            GroupAssignmentModel.evento_id == evento_id,
            GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
            GroupAssignmentModel.inscripcion_id.in_(list(inscripcion_ids)),
        )
        rows = list((await self._session.execute(stmt)).scalars().all())
        removed_ids: List[int] = []
        for row in rows:
            removed_ids.append(row.inscripcion_id)
            await self._session.delete(row)
        await self._session.flush()
        return removed_ids

    async def rename_team(
        self,
        evento_id: int,
        team_identifier: str,
        nuevo_nombre: str,
        *,
        tipo_grupo: TipoGrupo = TipoGrupo.EQUIPO_COMPETICION,
        color: Optional[str] = None,
    ) -> Tuple[str, int, Optional[str]]:
        identifier = team_identifier.strip()
        cleaned_new_name = nuevo_nombre.strip()
        old_name: str = identifier

        # Allow passing either a GroupAssignment ID or the group's current name
        if identifier.isdigit():
            id_stmt = select(GroupAssignmentModel).where(
                GroupAssignmentModel.id == int(identifier),
                GroupAssignmentModel.evento_id == evento_id,
                GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
            )
            row = (await self._session.execute(id_stmt)).scalar_one_or_none()
            if row is not None:
                old_name = row.nombre_grupo

        # Find all members belonging to old_name (case-insensitive fallback)
        members_stmt = select(GroupAssignmentModel).where(
            GroupAssignmentModel.evento_id == evento_id,
            GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
            func.lower(GroupAssignmentModel.nombre_grupo) == old_name.lower(),
        )
        members = list((await self._session.execute(members_stmt)).scalars().all())
        if not members:
            raise EntityNotFoundError(
                f"No se encontró el grupo '{team_identifier}' en el evento {evento_id}."
            )

        canonical_old_name = members[0].nombre_grupo
        resolved_color = (
            color.strip() if color and color.strip() else members[0].color
        )

        # Prevent merging into an already existing group with a different name
        if canonical_old_name.lower() != cleaned_new_name.lower():
            conflict_stmt = (
                select(GroupAssignmentModel.id)
                .where(
                    GroupAssignmentModel.evento_id == evento_id,
                    GroupAssignmentModel.tipo_grupo == tipo_grupo.value,
                    func.lower(GroupAssignmentModel.nombre_grupo)
                    == cleaned_new_name.lower(),
                )
                .limit(1)
            )
            conflict = (await self._session.execute(conflict_stmt)).scalar_one_or_none()
            if conflict is not None:
                raise EntityAlreadyExistsError(
                    f"Ya existe un grupo llamado '{cleaned_new_name}' en este campamento."
                )

        for member in members:
            member.nombre_grupo = cleaned_new_name
            if color is not None:
                member.color = resolved_color

        await self._session.flush()
        return canonical_old_name, len(members), resolved_color
