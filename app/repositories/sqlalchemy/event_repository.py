from __future__ import annotations

from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.entities import EventEntity
from app.repositories.interfaces import EventRepositoryInterface
from app.repositories.sqlalchemy.mappers import event_model_to_entity
from app.repositories.sqlalchemy.models import EventModel


class SQLAlchemyEventRepository(EventRepositoryInterface):
    """Async SQLAlchemy implementation of EventRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, event: EventEntity) -> EventEntity:
        model = EventModel(
            nombre=event.nombre,
            anio=event.anio,
            costo_base=event.costo_base,
            costo_profe=event.costo_profe,
            fecha_inicio=event.fecha_inicio,
            fecha_fin=event.fecha_fin,
            activo=event.activo,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return event_model_to_entity(model)

    async def get_by_id(self, event_id: int) -> Optional[EventEntity]:
        stmt = select(EventModel).where(EventModel.id == event_id)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def get_by_name_and_year(
        self, nombre: str, anio: int
    ) -> Optional[EventEntity]:
        stmt = select(EventModel).where(
            EventModel.nombre == nombre,
            EventModel.anio == anio,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def get_latest_active(self) -> Optional[EventEntity]:
        stmt = (
            select(EventModel)
            .where(EventModel.activo.is_(True))
            .order_by(EventModel.anio.desc(), EventModel.fecha_inicio.desc(), EventModel.id.desc())
            .limit(1)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        stmt = select(EventModel)

        if anio is not None:
            stmt = stmt.where(EventModel.anio == anio)
        if activo is not None:
            stmt = stmt.where(EventModel.activo == activo)

        stmt = (
            stmt.order_by(EventModel.anio.desc(), EventModel.fecha_inicio.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(stmt)
        return [event_model_to_entity(model) for model in result.scalars().all()]
