from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import List, Optional, Tuple

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import EntityNotFoundError
from app.domain.entities import EnrollmentEntity
from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    GrupoSanguineo,
    RolEvento,
)
from app.repositories.interfaces import EnrollmentRepositoryInterface
from app.repositories.sqlalchemy.mappers import enrollment_model_to_entity
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    PersonModel,
    TransportLogisticsModel,
)


class SQLAlchemyEnrollmentRepository(EnrollmentRepositoryInterface):
    """Async SQLAlchemy implementation of EnrollmentRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, enrollment: EnrollmentEntity) -> EnrollmentEntity:
        model = EnrollmentModel(
            evento_id=enrollment.evento_id,
            persona_id=enrollment.persona_id,
            rol_evento=enrollment.rol_evento.value,
            estado_inscripcion=enrollment.estado_inscripcion.value,
            estado_pago=enrollment.estado_pago.value,
            tarifa_asignada=enrollment.tarifa_asignada,
            tarifa_override_motivo=enrollment.tarifa_override_motivo,
            tarifa_override_por_id=enrollment.tarifa_override_por_id,
            tarifa_override_at=enrollment.tarifa_override_at,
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

    async def update_payment_status(
        self, enrollment_id: int, estado_pago: EstadoPago
    ) -> EnrollmentEntity:
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == enrollment_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )

        model.estado_pago = estado_pago.value
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["persona"])
        return enrollment_model_to_entity(model, include_persona=True)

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
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == enrollment_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )

        model.tarifa_asignada = tarifa_asignada
        model.tarifa_override_motivo = motivo
        model.tarifa_override_por_id = override_por_id
        model.tarifa_override_at = override_at
        model.estado_pago = estado_pago.value
        await self._session.flush()
        await self._session.refresh(model, attribute_names=["persona"])
        return enrollment_model_to_entity(model, include_persona=True)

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
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == enrollment_id)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )

        if estado_inscripcion is not None:
            model.estado_inscripcion = estado_inscripcion.value
        if va_colectivo_ida is not None:
            model.va_colectivo_ida = va_colectivo_ida
        if va_colectivo_vuelta is not None:
            model.va_colectivo_vuelta = va_colectivo_vuelta

        model.obra_social = obra_social
        model.grupo_sanguineo = (
            grupo_sanguineo.value if grupo_sanguineo is not None else None
        )
        model.alergias_condiciones = alergias_condiciones
        model.restriccion_alimentaria = restriccion_alimentaria

        if (
            va_colectivo_ida is not None
            or va_colectivo_vuelta is not None
            or estado_inscripcion is not None
        ):
            await self._sync_transport_flags(model)

        await self._session.flush()
        await self._session.refresh(model, attribute_names=["persona"])
        return enrollment_model_to_entity(model, include_persona=True)

    async def _sync_transport_flags(self, model: EnrollmentModel) -> None:
        """Keep TransportLogisticsModel in sync when EnrollmentModel transport/attendance changes."""
        t_stmt = select(TransportLogisticsModel).where(
            TransportLogisticsModel.inscripcion_id == model.id
        )
        transport = (await self._session.execute(t_stmt)).scalar_one_or_none()
        if transport is None:
            return
        transport.viaja_ida = bool(model.va_colectivo_ida)
        transport.viaja_vuelta = bool(model.va_colectivo_vuelta)
        is_cancelled = model.estado_inscripcion == EstadoInscripcion.CANCELADA.value
        if not transport.viaja_ida or is_cancelled:
            transport.check_in_ida = False
        if not transport.viaja_vuelta or is_cancelled:
            transport.check_in_vuelta = False

    async def update_enrollment_details(
        self,
        enrollment_id: int,
        *,
        rol_evento: Optional[RolEvento] = None,
        estado_inscripcion: Optional[EstadoInscripcion] = None,
        va_colectivo_ida: Optional[bool] = None,
        va_colectivo_vuelta: Optional[bool] = None,
    ) -> EnrollmentEntity:
        stmt = (
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == enrollment_id)
        )
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={enrollment_id}."
            )
        if rol_evento is not None:
            model.rol_evento = rol_evento.value
        if estado_inscripcion is not None:
            model.estado_inscripcion = estado_inscripcion.value
        if va_colectivo_ida is not None:
            model.va_colectivo_ida = va_colectivo_ida
        if va_colectivo_vuelta is not None:
            model.va_colectivo_vuelta = va_colectivo_vuelta

        await self._sync_transport_flags(model)

        await self._session.flush()
        await self._session.refresh(model, attribute_names=["persona"])
        return enrollment_model_to_entity(model, include_persona=True)

    async def delete(self, enrollment_id: int) -> bool:
        stmt = select(EnrollmentModel).where(EnrollmentModel.id == enrollment_id)
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            return False
        await self._session.delete(model)
        await self._session.flush()
        return True
