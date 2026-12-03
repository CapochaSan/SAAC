from __future__ import annotations

from typing import List, Optional, Tuple

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain.entities import EnrollmentEntity
from app.domain.enums import EstadoPago, RolEvento
from app.repositories.interfaces import EnrollmentRepositoryInterface
from app.repositories.sqlalchemy.mappers import enrollment_model_to_entity
from app.repositories.sqlalchemy.models import EnrollmentModel, PersonModel


class SQLAlchemyEnrollmentRepository(EnrollmentRepositoryInterface):
    """Async SQLAlchemy implementation of EnrollmentRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, enrollment: EnrollmentEntity) -> EnrollmentEntity:
        model = EnrollmentModel(
            evento_id=enrollment.evento_id,
            persona_id=enrollment.persona_id,
            rol_evento=enrollment.rol_evento.value,
            estado_pago=enrollment.estado_pago.value,
            va_colectivo_ida=enrollment.va_colectivo_ida,
            va_colectivo_vuelta=enrollment.va_colectivo_vuelta,
            obra_social=enrollment.obra_social,
            grupo_sanguineo=(
                enrollment.grupo_sanguineo.value
                if enrollment.grupo_sanguineo is not None
                else None
            ),
            alergias_condiciones=enrollment.alergias_condiciones,
            restriccion_alimentaria=enrollment.restriccion_alimentaria,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["persona"])
        return enrollment_model_to_entity(model, include_persona=True)

    async def get_by_id(self, enrollment_id: int) -> Optional[EnrollmentEntity]:
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == enrollment_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return enrollment_model_to_entity(model) if model else None

    async def get_by_event_and_person(
        self, evento_id: int, persona_id: int
    ) -> Optional[EnrollmentEntity]:
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(
                EnrollmentModel.evento_id == evento_id,
                EnrollmentModel.persona_id == persona_id,
            )
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return enrollment_model_to_entity(model) if model else None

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
        filters = [EnrollmentModel.evento_id == evento_id]

        if rol_evento is not None:
            filters.append(EnrollmentModel.rol_evento == rol_evento.value)
        if estado_pago is not None:
            filters.append(EnrollmentModel.estado_pago == estado_pago.value)
        if va_colectivo_ida is not None:
            filters.append(EnrollmentModel.va_colectivo_ida == va_colectivo_ida)
        if va_colectivo_vuelta is not None:
            filters.append(EnrollmentModel.va_colectivo_vuelta == va_colectivo_vuelta)
        if con_restriccion_alimentaria is True:
            filters.append(
                and_(
                    EnrollmentModel.restriccion_alimentaria.is_not(None),
                    func.trim(EnrollmentModel.restriccion_alimentaria) != "",
                )
            )
        elif con_restriccion_alimentaria is False:
            filters.append(
                or_(
                    EnrollmentModel.restriccion_alimentaria.is_(None),
                    func.trim(EnrollmentModel.restriccion_alimentaria) == "",
                )
            )
        if con_alergias is True:
            filters.append(
                and_(
                    EnrollmentModel.alergias_condiciones.is_not(None),
                    func.trim(EnrollmentModel.alergias_condiciones) != "",
                )
            )
        elif con_alergias is False:
            filters.append(
                or_(
                    EnrollmentModel.alergias_condiciones.is_(None),
                    func.trim(EnrollmentModel.alergias_condiciones) == "",
                )
            )

        need_person_join = bool(search and search.strip())

        count_stmt = select(func.count(EnrollmentModel.id))
        if need_person_join:
            count_stmt = count_stmt.join(
                PersonModel, EnrollmentModel.persona_id == PersonModel.id
            )
            pattern = f"%{search.strip()}%"
            filters.append(
                or_(
                    PersonModel.nombre_completo.ilike(pattern),
                    PersonModel.dni.ilike(pattern),
                )
            )

        count_stmt = count_stmt.where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        items_stmt = (
            select(EnrollmentModel)
            .join(PersonModel, EnrollmentModel.persona_id == PersonModel.id)
            .options(selectinload(EnrollmentModel.persona))
            .where(*filters)
            .order_by(PersonModel.nombre_completo.asc(), EnrollmentModel.id.asc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(items_stmt)
        items = [
            enrollment_model_to_entity(model, include_persona=True)
            for model in result.scalars().all()
        ]
        return items, total
