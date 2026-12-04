from __future__ import annotations

from typing import List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain.entities import EnrollmentEntity, TransportLogisticsEntity
from app.models.logistics import TransportLogisticsModel
from app.repositories.interfaces import LogisticsRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    enrollment_model_to_entity,
    transport_logistics_model_to_entity,
)
from app.repositories.sqlalchemy.models import EnrollmentModel, PersonModel


class SQLAlchemyLogisticsRepository(LogisticsRepositoryInterface):
    """Async SQLAlchemy implementation of LogisticsRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_transport_by_inscription(
        self, inscripcion_id: int
    ) -> Optional[TransportLogisticsEntity]:
        stmt = select(TransportLogisticsModel).where(
            TransportLogisticsModel.inscripcion_id == inscripcion_id
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return transport_logistics_model_to_entity(model) if model else None

    async def upsert_transport(
        self, transport: TransportLogisticsEntity
    ) -> TransportLogisticsEntity:
        stmt = select(TransportLogisticsModel).where(
            TransportLogisticsModel.inscripcion_id == transport.inscripcion_id
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()

        if model is None:
            model = TransportLogisticsModel(
                inscripcion_id=transport.inscripcion_id,
                evento_id=transport.evento_id,
                viaja_ida=transport.viaja_ida,
                viaja_vuelta=transport.viaja_vuelta,
                check_in_ida=transport.check_in_ida,
                check_in_vuelta=transport.check_in_vuelta,
                observaciones=transport.observaciones,
            )
            self._session.add(model)
        else:
            model.viaja_ida = transport.viaja_ida
            model.viaja_vuelta = transport.viaja_vuelta
            model.check_in_ida = transport.check_in_ida
            model.check_in_vuelta = transport.check_in_vuelta
            model.observaciones = transport.observaciones

        # Keep EnrollmentModel transport flags in sync inside the same ACID transaction
        enr_stmt = select(EnrollmentModel).where(
            EnrollmentModel.id == transport.inscripcion_id
        )
        enr_model = (await self._session.execute(enr_stmt)).scalar_one_or_none()
        if enr_model is not None:
            enr_model.va_colectivo_ida = transport.viaja_ida
            enr_model.va_colectivo_vuelta = transport.viaja_vuelta

        await self._session.flush()
        await self._session.refresh(model)
        return transport_logistics_model_to_entity(model)

    async def list_event_enrollments_with_transport(
        self, evento_id: int
    ) -> List[Tuple[EnrollmentEntity, Optional[TransportLogisticsEntity]]]:
        stmt = (
            select(EnrollmentModel, TransportLogisticsModel)
            .join(PersonModel, EnrollmentModel.persona_id == PersonModel.id)
            .outerjoin(
                TransportLogisticsModel,
                TransportLogisticsModel.inscripcion_id == EnrollmentModel.id,
            )
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.evento_id == evento_id)
            .order_by(PersonModel.nombre_completo.asc(), EnrollmentModel.id.asc())
        )
        result = await self._session.execute(stmt)
        rows: List[
            Tuple[EnrollmentEntity, Optional[TransportLogisticsEntity]]
        ] = []
        for enrollment_row, transport_row in result.all():
            rows.append(
                (
                    enrollment_model_to_entity(
                        enrollment_row, include_persona=True
                    ),
                    (
                        transport_logistics_model_to_entity(transport_row)
                        if transport_row is not None
                        else None
                    ),
                )
            )
        return rows
