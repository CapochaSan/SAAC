import re
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.dependencies import (
    get_current_user,
    get_event_service,
    require_sami_integration_access,
)
from app.api.v1.endpoints.admin_import import ExcelImportReportResponse
from app.core.database import get_db_session
from app.core.exceptions import EntityNotFoundError
from app.domain.entities import UserEntity
from app.domain.enums import EstadoInscripcion, EventStatus
from app.repositories.sqlalchemy.models import EnrollmentModel, EventModel
from app.schemas.event import (
    EventCollaboratorResponse,
    EventCollaboratorsListResponse,
    EventCreate,
    EventInvitationCreate,
    EventInvitationResponse,
    EventResponse,
    EventStatusUpdate,
    EventUpdate,
)
from app.services.event_service import EventService
from app.services.excel_importer import ExcelImporterService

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
    event_status: Optional[EventStatus] = Query(
        default=None,
        alias="status",
        description="Filtrar por ciclo de vida del evento: ACTIVE o ARCHIVED.",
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
        status=event_status,
        skip=skip,
        limit=limit,
    )
    return [EventResponse.model_validate(event) for event in events]


@router.put(
    "/{event_id}",
    response_model=EventResponse,
    summary="Editar datos generales de un campamento (nombre, fechas, ubicación, arancel base)",
)
async def update_event(
    event_id: int,
    payload: EventUpdate,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    updated = await event_service.update_event(
        event_id=event_id,
        data=payload,
        actor=current_user,
    )
    return EventResponse.model_validate(updated)


@router.patch(
    "/{event_id}/status",
    response_model=EventResponse,
    summary="Archivar o reactivar un campamento (ACTIVE / ARCHIVED)",
)
async def update_event_status(
    event_id: int,
    payload: EventStatusUpdate,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    updated = await event_service.update_event_status(
        event_id=event_id,
        status=payload.status,
        actor=current_user,
    )
    return EventResponse.model_validate(updated)


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar definitivamente un campamento (borrado en cascada seguro)",
)
async def delete_event(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await event_service.delete_event(
        event_id=event_id,
        actor=current_user,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{event_id}/import-excel",
    response_model=ExcelImportReportResponse,
    status_code=status.HTTP_200_OK,
    summary="Importar masivamente planilla Excel (.xlsx / .csv) directamente en un campamento",
)
async def import_excel_for_event(
    event_id: int,
    file: UploadFile = File(
        ..., description="Planilla oficial .xlsx o .csv del campamento."
    ),
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ExcelImportReportResponse:
    await event_service.assert_can_manage_event(event_id, current_user)
    content = await file.read()
    importer = ExcelImporterService(session)
    report = await importer.import_file(
        file_bytes=content,
        filename=file.filename or "planilla.xlsx",
        evento_id=event_id,
        actor_user_id=current_user.id,
    )
    return ExcelImportReportResponse(**report.to_dict())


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


class SamiCandidatePersonaResponse(BaseModel):
    dni: str
    nombreCompleto: str
    fechaNacimiento: Optional[str] = None
    sexo: Optional[str] = None
    telefono: Optional[str] = None
    tutorNombre: Optional[str] = None
    tutorTelefono: Optional[str] = None


class SamiCandidatesExportResponse(BaseModel):
    eventId: str
    eventName: str
    personas: List[SamiCandidatePersonaResponse]


@router.get(
    "/{event_id}/export-sami-candidates",
    response_model=SamiCandidatesExportResponse,
    summary="Exportar candidatos inscriptos de un campamento hacia SAMI (Fase 1)",
)
async def export_sami_candidates(
    event_id: int,
    _: Optional[UserEntity] = Depends(require_sami_integration_access),
    session: AsyncSession = Depends(get_db_session),
) -> SamiCandidatesExportResponse:
    event = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(
            f"No se encontró el evento con id={event_id}."
        )

    enrollments = (
        await session.execute(
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(
                EnrollmentModel.evento_id == event_id,
                EnrollmentModel.estado_inscripcion
                != EstadoInscripcion.CANCELADA.value,
            )
        )
    ).scalars().all()

    seen_dnis: set[str] = set()
    personas: List[SamiCandidatePersonaResponse] = []
    for enrollment in enrollments:
        person = enrollment.persona
        if person is None:
            continue
        dni_clean = re.sub(r"\D", "", person.dni or "")
        if not dni_clean or dni_clean in seen_dnis:
            continue
        seen_dnis.add(dni_clean)

        sexo_raw = (person.sexo or "").strip().upper()
        sexo_norm = sexo_raw if sexo_raw in ("M", "F") else None

        personas.append(
            SamiCandidatePersonaResponse(
                dni=dni_clean,
                nombreCompleto=person.nombre_completo.strip(),
                fechaNacimiento=(
                    person.fecha_nacimiento.isoformat()
                    if person.fecha_nacimiento
                    else None
                ),
                sexo=sexo_norm,
                telefono=person.tutor_telefono or None,
                tutorNombre=person.tutor_nombre or None,
                tutorTelefono=person.tutor_telefono or None,
            )
        )

    return SamiCandidatesExportResponse(
        eventId=str(event.id),
        eventName=event.nombre,
        personas=personas,
    )
