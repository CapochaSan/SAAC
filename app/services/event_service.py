from __future__ import annotations

from typing import List, Optional

from app.core.exceptions import EntityAlreadyExistsError, EntityNotFoundError
from app.domain.entities import EventEntity
from app.repositories.interfaces import EventRepositoryInterface
from app.schemas.event import EventCreate


class EventService:
    """Use cases for Camp / Event management."""

    def __init__(self, event_repository: EventRepositoryInterface) -> None:
        self._event_repo = event_repository

    async def create_event(self, data: EventCreate) -> EventEntity:
        nombre = data.nombre.strip()
        existing = await self._event_repo.get_by_name_and_year(nombre, data.anio)
        if existing is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un evento llamado '{nombre}' para el año {data.anio}."
            )

        entity = EventEntity(
            nombre=nombre,
            anio=data.anio,
            costo_base=data.costo_base,
            costo_profe=data.costo_profe,
            fecha_inicio=data.fecha_inicio,
            fecha_fin=data.fecha_fin,
            activo=data.activo,
        )
        return await self._event_repo.create(entity)

    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        return await self._event_repo.list_events(
            anio=anio,
            activo=activo,
            skip=skip,
            limit=limit,
        )

    async def get_event_by_id(self, event_id: int) -> EventEntity:
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        return event
