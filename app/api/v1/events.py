from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.dependencies import get_current_user, get_event_service
from app.domain.entities import UserEntity
from app.schemas.event import (
    EventCollaboratorResponse,
    EventCollaboratorsListResponse,
    EventCreate,
    EventInvitationCreate,
    EventInvitationResponse,
    EventResponse,
)
from app.services.event_service import EventService

router = APIRouter(prefix="/events", tags=["Eventos / Campamentos"])


@router.post(
    "/",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un nuevo evento / campamento (asigna al creador como Admin del evento)",
)
@router.post(
    "",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
async def create_event(
    payload: EventCreate,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    created = await event_service.create_event(payload, creator=current_user)
    return EventResponse.model_validate(created)


@router.get(
    "/",
    response_model=List[EventResponse],
    summary="Listar eventos / campamentos accesibles para el usuario autenticado",
)
@router.get(
    "",
    response_model=List[EventResponse],
    include_in_schema=False,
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
    current_user: UserEntity = Depends(get_current_user),
) -> List[EventResponse]:
    events = await event_service.list_events_for_user(
        current_user,
        anio=anio,
        activo=activo,
        skip=skip,
        limit=limit,
    )
    return [EventResponse.model_validate(event) for event in events]


@router.get(
    "/{event_id}",
    response_model=EventResponse,
    summary="Obtener detalle de un evento por ID (con validación de acceso)",
)
async def get_event(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    event = await event_service.get_event_for_user(event_id, current_user)
    return EventResponse.model_validate(event)


@router.post(
    "/{event_id}/invitations",
    response_model=EventInvitationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Invitar colaborador existente o por email a un campamento con un rol específico",
)
async def invite_event_collaborator(
    event_id: int,
    payload: EventInvitationCreate,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventInvitationResponse:
    invitation = await event_service.invite_collaborator(
        event_id=event_id,
        data=payload,
        actor=current_user,
    )
    return EventInvitationResponse.model_validate(invitation)


@router.get(
    "/{event_id}/collaborators",
    response_model=EventCollaboratorsListResponse,
    summary="Listar colaboradores activos e invitaciones pendientes del campamento",
)
async def list_event_collaborators(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventCollaboratorsListResponse:
    collaborators, invitations = await event_service.list_collaborators(
        event_id=event_id,
        actor=current_user,
    )
    return EventCollaboratorsListResponse(
        evento_id=event_id,
        colaboradores=[
            EventCollaboratorResponse.model_validate(c) for c in collaborators
        ],
        invitaciones_pendientes=[
            EventInvitationResponse.model_validate(i) for i in invitations
        ],
    )


@router.delete(
    "/{event_id}/collaborators/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revocar acceso de un colaborador del campamento",
)
async def revoke_event_collaborator(
    event_id: int,
    user_id: int,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await event_service.revoke_collaborator(
        event_id=event_id,
        target_user_id=user_id,
        actor=current_user,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/{event_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cancelar una invitación pendiente del campamento",
)
async def revoke_event_invitation(
    event_id: int,
    invitation_id: int,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await event_service.revoke_invitation(
        event_id=event_id,
        invitation_id=invitation_id,
        actor=current_user,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
