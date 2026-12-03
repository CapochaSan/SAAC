from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies import get_current_user, get_event_service, require_roles
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.schemas.event import EventCreate, EventResponse
from app.services.event_service import EventService

router = APIRouter(prefix="/events", tags=["Eventos / Campamentos"])


@router.post(
    "/",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un nuevo evento / campamento (solo Admin)",
)
async def create_event(
    payload: EventCreate,
    event_service: EventService = Depends(get_event_service),
    _: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> EventResponse:
    created = await event_service.create_event(payload)
    return EventResponse.model_validate(created)


@router.get(
    "/",
    response_model=List[EventResponse],
    summary="Listar eventos / campamentos con filtros opcionales",
)
async def list_events(
    anio: Optional[int] = Query(
        default=None,
        alias="año",
        ge=2000,
        le=2100,
        description="Filtrar por año del evento.",
    ),
    activo: Optional[bool] = Query(
        default=None,
        description="Filtrar por estado activo/inactivo.",
    ),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    event_service: EventService = Depends(get_event_service),
    _: UserEntity = Depends(get_current_user),
) -> List[EventResponse]:
    events = await event_service.list_events(
        anio=anio,
        activo=activo,
        skip=skip,
        limit=limit,
    )
    return [EventResponse.model_validate(event) for event in events]


@router.get(
    "/{event_id}",
    response_model=EventResponse,
    summary="Obtener detalle de un evento por ID",
)
async def get_event(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    _: UserEntity = Depends(get_current_user),
) -> EventResponse:
    event = await event_service.get_event_by_id(event_id)
    return EventResponse.model_validate(event)
