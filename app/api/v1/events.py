from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import re
import secrets
from typing import Any, Dict, List, Literal, Optional, Tuple
import unicodedata

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.dependencies import (
    get_current_user,
    get_event_service,
    require_sami_integration_access,
)
from app.api.v1.endpoints.admin_import import ExcelImportReportResponse
from app.core.config import settings
from app.core.database import get_db_session
from app.core.exceptions import EntityNotFoundError
from app.core.security import hash_password
from app.domain.entities import UserEntity
from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    EventStatus,
    RolEvento,
    RoleName,
)
from app.domain.financial_rules import ZERO, calculate_role_tariff
from app.domain.name_utils import compose_full_name, split_spanish_full_name
from app.utils.phone import format_whatsapp_url, sanitize_phone
from app.models.event_access import ExternalInviteModel
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    PersonModel,
    RoleModel,
    UserModel,
)
from app.schemas.auth import ExternalInviteCreate, ExternalInviteResponse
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


async def _sync_event_to_sami_agenda(
    session: AsyncSession,
    event_id: int,
    force_delete: bool = False,
) -> Dict[str, Any]:
    """Non-blocking S2S upsert/delete of a SAAC camp as ACTIVIDAD_ESPECIAL in SAMI Agenda."""
    ev = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if ev is None and not force_delete:
        return {"synced": False, "sami_agenda_event_id": None, "message": "Evento no encontrado."}

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not sami_url or not api_key:
        return {
            "synced": False,
            "sami_agenda_event_id": getattr(ev, "sami_agenda_event_id", None),
            "message": "Integración con SAMI no configurada en este entorno.",
        }

    headers = {"X-Ecosistema-Key": api_key}
    should_delete = (
        force_delete
        or ev is None
        or not bool(ev.sincronizar_agenda_sami)
        or not bool(ev.activo)
        or str(ev.status) == "ARCHIVED"
    )

    if should_delete:
        if ev is not None and not ev.sami_agenda_event_id and not force_delete:
            return {"synced": True, "sami_agenda_event_id": None, "message": "Sincronización desactivada."}
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                await client.delete(
                    f"{sami_url}/api/v1/integracion/saac/agenda-sync/{event_id}",
                    headers=headers,
                )
            if ev is not None and not force_delete:
                ev.sami_agenda_event_id = None
                await session.commit()
            return {"synced": True, "sami_agenda_event_id": None, "message": "Actividad retirada de la Agenda de SAMI."}
        except httpx.HTTPError:
            return {
                "synced": False,
                "sami_agenda_event_id": getattr(ev, "sami_agenda_event_id", None),
                "message": "No se pudo conectar con SAMI para quitar el evento de Agenda.",
            }

    assert ev is not None
    payload = {
        "saacEventId": str(ev.id),
        "titulo": ev.nombre,
        "fechaInicio": ev.fecha_inicio.isoformat(),
        "horaInicio": ev.hora_inicio or "09:00",
        "fechaFin": ev.fecha_fin.isoformat(),
        "horaFin": ev.hora_fin or "18:00",
        "ubicacion": ev.ubicacion or None,
        "esGeneralIglesia": bool(ev.es_general_iglesia),
        "ministerioId": None if ev.es_general_iglesia else (ev.ministerio_id or None),
        "descripcion": f"Campamento gestionado en SAAC ({ev.nombre}).",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{sami_url}/api/v1/integracion/saac/agenda-sync",
                json=payload,
                headers=headers,
            )
        if resp.status_code != 200:
            return {
                "synced": False,
                "sami_agenda_event_id": ev.sami_agenda_event_id,
                "message": f"SAMI respondió HTTP {resp.status_code} al sincronizar la Agenda.",
            }
        data = resp.json()
        sami_id = str(data.get("samiAgendaEventId") or "").strip() or None
        ev.sami_agenda_event_id = sami_id
        await session.commit()
        return {
            "synced": True,
            "sami_agenda_event_id": sami_id,
            "synced_at": data.get("syncedAt"),
            "message": "Campamento sincronizado con la Agenda de SAMI.",
        }
    except httpx.HTTPError:
        return {
            "synced": False,
            "sami_agenda_event_id": ev.sami_agenda_event_id,
            "message": "Cambios guardados en SAAC, pero SAMI no respondió. Podés reintentar la sincronización.",
        }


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
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    created = await event_service.create_event(payload, creator=current_user)
    extra_create: Dict[str, Any] = {}
    if payload.hora_inicio is not None:
        extra_create["hora_inicio"] = payload.hora_inicio
    if payload.hora_fin is not None:
        extra_create["hora_fin"] = payload.hora_fin
    if payload.sincronizar_agenda_sami:
        extra_create["sincronizar_agenda_sami"] = True
    if extra_create:
        from sqlalchemy import update as sa_update

        await session.execute(
            sa_update(EventModel)
            .where(EventModel.id == created.id)
            .values(**extra_create)
        )
        await session.commit()
        for k, v in extra_create.items():
            setattr(created, k, v)
    if payload.sincronizar_agenda_sami:
        sync_res = await _sync_event_to_sami_agenda(session, created.id)
        setattr(created, "sami_agenda_event_id", sync_res.get("sami_agenda_event_id"))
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
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    updated = await event_service.update_event(
        event_id=event_id,
        data=payload,
        actor=current_user,
    )
    extra_updates: Dict[str, Any] = {}
    if payload.ubicacion_url is not None:
        extra_updates["ubicacion_url"] = payload.ubicacion_url.strip() or None
    if payload.coordenadas is not None:
        extra_updates["coordenadas"] = payload.coordenadas.strip() or None
    if payload.es_general_iglesia is not None:
        extra_updates["es_general_iglesia"] = payload.es_general_iglesia
    if payload.ministerio_id is not None:
        extra_updates["ministerio_id"] = payload.ministerio_id.strip() or None
    if payload.ministerio_nombre is not None:
        extra_updates["ministerio_nombre"] = payload.ministerio_nombre.strip() or None
    if payload.hora_inicio is not None:
        extra_updates["hora_inicio"] = payload.hora_inicio.strip() or None
    if payload.hora_fin is not None:
        extra_updates["hora_fin"] = payload.hora_fin.strip() or None
    if payload.sincronizar_agenda_sami is not None:
        extra_updates["sincronizar_agenda_sami"] = payload.sincronizar_agenda_sami
    if payload.permitir_solapamiento_cronograma is not None:
        extra_updates["permitir_solapamiento_cronograma"] = (
            payload.permitir_solapamiento_cronograma
        )

    if extra_updates:
        from sqlalchemy import update as sa_update

        await session.execute(
            sa_update(EventModel)
            .where(EventModel.id == event_id)
            .values(**extra_updates)
        )
        await session.commit()
        for k, v in extra_updates.items():
            setattr(updated, k, v)

    ev_orm = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if ev_orm is not None:
        if ev_orm.sincronizar_agenda_sami or ev_orm.sami_agenda_event_id:
            await _sync_event_to_sami_agenda(session, event_id)
            await session.refresh(ev_orm)
        for col in (
            "hora_inicio",
            "hora_fin",
            "sami_agenda_event_id",
            "sincronizar_agenda_sami",
            "permitir_solapamiento_cronograma",
            "ubicacion_url",
            "coordenadas",
            "es_general_iglesia",
            "ministerio_id",
            "ministerio_nombre",
        ):
            setattr(updated, col, getattr(ev_orm, col))

    return EventResponse.model_validate(updated)


@router.post(
    "/{event_id}/sync-agenda-sami",
    summary="Sincronizar o reintentar publicación del campamento en la Agenda de SAMI",
)
async def sync_event_agenda_sami(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Dict[str, Any]:
    await event_service.assert_can_manage_event(event_id, current_user)
    return await _sync_event_to_sami_agenda(session, event_id)


@router.patch(
    "/{event_id}/status",
    response_model=EventResponse,
    summary="Archivar o reactivar un campamento (ACTIVE / ARCHIVED)",
)
async def update_event_status(
    event_id: int,
    payload: EventStatusUpdate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EventResponse:
    updated = await event_service.update_event_status(
        event_id=event_id,
        status=payload.status,
        actor=current_user,
    )
    await _sync_event_to_sami_agenda(session, event_id)
    return EventResponse.model_validate(updated)


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar definitivamente un campamento (borrado en cascada seguro)",
)
async def delete_event(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await _sync_event_to_sami_agenda(session, event_id, force_delete=True)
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
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Any:
    await event_service.assert_can_manage_event(event_id, current_user)
    email_norm = str(payload.email).strip().lower()

    # Check local user first for mandatory exception / external users
    local_user = (
        await session.execute(
            select(UserModel).where(func.lower(UserModel.email) == email_norm)
        )
    ).scalar_one_or_none()
    bypass_sami = (
        email_norm == "administrador@saac"
        or (local_user is not None and local_user.username == "administrador")
        or (local_user is not None and bool(getattr(local_user, "is_external", False)))
    )

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not bypass_sami and sami_url and api_key:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"{sami_url}/api/v1/integracion/saac/usuarios/verificar",
                    params={"email": email_norm},
                    headers={"X-Ecosistema-Key": api_key},
                )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"No se pudo verificar el correo en SAMI ({sami_url}). Verificá que el servicio esté activo.",
            ) from exc

        if resp.status_code != status.HTTP_200_OK:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"SAMI respondió con error HTTP {resp.status_code} al verificar el usuario.",
            )

        sami_user_data = resp.json()
        if not sami_user_data.get("exists"):
            return JSONResponse(
                status_code=status.HTTP_404_NOT_FOUND,
                content={
                    "detail": "Este correo no tiene cuenta registrada en SAMI.",
                    "existsInSami": False,
                },
            )

        usuario_info = sami_user_data.get("usuario") or {}
        sami_nombre = str(usuario_info.get("nombre") or "").strip() or email_norm.split("@")[0]
        sami_avatar = usuario_info.get("avatarUrl") or None
        if local_user is None:
            base_username = re.sub(r"[^a-zA-Z0-9._-]", "", email_norm.split("@")[0])[:48] or "sami_user"
            candidate_username = base_username
            suffix = 1
            while (
                await session.execute(
                    select(UserModel.id).where(UserModel.username == candidate_username)
                )
            ).scalar_one_or_none() is not None:
                candidate_username = f"{base_username[:42]}_{suffix}"
                suffix += 1
            role_row = (
                await session.execute(
                    select(RoleModel).where(RoleModel.nombre == payload.rol.value)
                )
            ).scalar_one_or_none()
            new_user = UserModel(
                username=candidate_username,
                email=email_norm,
                nombre_completo=sami_nombre[:200],
                hashed_password=hash_password(secrets.token_urlsafe(32)),
                avatar_url=sami_avatar,
                activo=True,
                is_external=False,
                roles=[role_row] if role_row is not None else [],
            )
            session.add(new_user)
            await session.commit()
        elif not local_user.avatar_url and sami_avatar:
            local_user.avatar_url = sami_avatar
            await session.commit()

    invitation = await event_service.invite_collaborator(
        event_id=event_id,
        data=payload,
        actor=current_user,
    )
    return EventInvitationResponse.model_validate(invitation)


def _vigencia_to_timedelta(vigencia: str) -> timedelta:
    if vigencia == "24h":
        return timedelta(hours=24)
    if vigencia == "7d":
        return timedelta(days=7)
    return timedelta(hours=72)


def _serialize_external_invite(inv: ExternalInviteModel) -> ExternalInviteResponse:
    expires = inv.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    used_at = inv.used_at
    if used_at is not None and used_at.tzinfo is None:
        used_at = used_at.replace(tzinfo=timezone.utc)
    created_at = inv.created_at
    if created_at is not None and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return ExternalInviteResponse(
        id=inv.id,
        token=inv.token,
        event_id=inv.event_id,
        email=inv.email,
        rol=RoleName(inv.role),
        expires_at=expires,
        used_at=used_at,
        revoked=inv.revoked,
        created_at=created_at,
        invite_path=f"/invitacion-externa/{inv.token}",
    )


async def _assert_admin_for_external_invites(
    event_id: int,
    current_user: UserEntity,
    event_service: EventService,
) -> None:
    if not current_user.has_role(RoleName.ADMIN):
        # Allow event-level Admin/creator too, rejecting Profe/Tesorero/Cocina/etc. with 403
        await event_service.assert_can_manage_event(event_id, current_user)
    else:
        # Ensure event exists
        await event_service.get_event_by_id(event_id)


@router.post(
    "/{event_id}/external-invites",
    response_model=ExternalInviteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generar invitación tokenizada para colaborador externo (solo Administradores)",
)
async def create_external_invite(
    event_id: int,
    payload: ExternalInviteCreate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ExternalInviteResponse:
    await _assert_admin_for_external_invites(event_id, current_user, event_service)

    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + _vigencia_to_timedelta(payload.vigencia)
    invite = ExternalInviteModel(
        token=token,
        event_id=event_id,
        email=str(payload.email).strip().lower() if payload.email else None,
        role=payload.rol.value,
        expires_at=expires_at,
        created_by_user_id=current_user.id,
        revoked=False,
    )
    session.add(invite)
    await session.commit()
    await session.refresh(invite)
    return _serialize_external_invite(invite)


@router.get(
    "/{event_id}/external-invites",
    response_model=List[ExternalInviteResponse],
    summary="Listar invitaciones externas del campamento (solo Administradores)",
)
async def list_external_invites(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> List[ExternalInviteResponse]:
    await _assert_admin_for_external_invites(event_id, current_user, event_service)
    rows = (
        await session.execute(
            select(ExternalInviteModel)
            .where(ExternalInviteModel.event_id == event_id)
            .order_by(ExternalInviteModel.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_external_invite(inv) for inv in rows]


@router.delete(
    "/{event_id}/external-invites/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revocar una invitación externa del campamento (solo Administradores)",
)
async def revoke_external_invite(
    event_id: int,
    invite_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await _assert_admin_for_external_invites(event_id, current_user, event_service)
    invite = (
        await session.execute(
            select(ExternalInviteModel).where(
                ExternalInviteModel.id == invite_id,
                ExternalInviteModel.event_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if invite is None:
        raise EntityNotFoundError(
            f"No se encontró la invitación externa id={invite_id} en este campamento."
        )
    invite.revoked = True
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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
    nombre: Optional[str] = None
    apellido: Optional[str] = None
    nombreCompleto: str
    fechaNacimiento: Optional[str] = None
    edad: Optional[int] = None
    sexo: Optional[str] = None
    telefono: Optional[str] = None
    domicilio: Optional[str] = None
    tutorNombre: Optional[str] = None
    telefonoEmergencia: Optional[str] = None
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
        fb_ap, fb_nom = split_spanish_full_name(person.nombre_completo)
        p_ap = (person.apellido or fb_ap).strip() or None
        p_nom = (person.nombre or fb_nom).strip() or None

        tel_personal, tel_emerg = _resolve_personal_and_emergency_phones(person)
        personas.append(
            SamiCandidatePersonaResponse(
                dni=dni_clean,
                nombre=p_nom,
                apellido=p_ap,
                nombreCompleto=person.nombre_completo.strip(),
                fechaNacimiento=(
                    person.fecha_nacimiento.isoformat()
                    if person.fecha_nacimiento
                    else None
                ),
                sexo=sexo_norm,
                telefono=tel_personal,
                domicilio=person.direccion or None,
                tutorNombre=person.tutor_nombre or None,
                telefonoEmergencia=tel_emerg,
                tutorTelefono=tel_emerg,
            )
        )

    return SamiCandidatesExportResponse(
        eventId=str(event.id),
        eventName=event.nombre,
        personas=personas,
    )


class SamiFilterOptionResponse(BaseModel):
    id: str
    nombre: str


class SamiFiltrosDisponiblesResponse(BaseModel):
    ministerios: List[SamiFilterOptionResponse] = Field(default_factory=list)
    celulas: List[SamiFilterOptionResponse] = Field(default_factory=list)
    estados: List[str] = Field(default_factory=list)


class SamiCandidateItemResponse(BaseModel):
    samiPersonaId: str
    dni: Optional[str] = None
    tieneDni: bool = False
    nombre: Optional[str] = None
    apellido: Optional[str] = None
    nombreCompleto: str
    fechaNacimiento: Optional[str] = None
    edad: Optional[int] = None
    sexo: Optional[str] = None
    telefono: Optional[str] = None
    email: Optional[str] = None
    domicilio: Optional[str] = None
    tutorNombre: Optional[str] = None
    telefonoEmergencia: Optional[str] = None
    tutorTelefono: Optional[str] = None
    estadoEclesiastico: str
    ministerios: List[SamiFilterOptionResponse] = Field(default_factory=list)
    celula: Optional[SamiFilterOptionResponse] = None
    yaInscriptoEnEvento: bool = False


class SamiCandidatesProxyResponse(BaseModel):
    iglesiaId: Optional[str] = None
    generadoEn: str
    total: int
    omitidosSinDni: int
    filtrosDisponibles: Optional[SamiFiltrosDisponiblesResponse] = None
    items: List[SamiCandidateItemResponse]


class SamiImportCandidateInput(BaseModel):
    samiPersonaId: Optional[str] = None
    dni: Optional[str] = None
    nombre: Optional[str] = None
    apellido: Optional[str] = None
    nombreCompleto: str
    fechaNacimiento: Optional[str] = None
    sexo: Optional[str] = None
    telefono: Optional[str] = None
    domicilio: Optional[str] = None
    tutorNombre: Optional[str] = None
    telefonoEmergencia: Optional[str] = None
    tutorTelefono: Optional[str] = None


class ImportFromSamiRequest(BaseModel):
    role: str = Field(default="Acampante")
    tarifa_asignada: Optional[Decimal] = Field(default=None, ge=0)
    personas: List[SamiImportCandidateInput] = Field(..., min_length=1, max_length=2000)


class ImportFromSamiErrorItem(BaseModel):
    dni: str
    motivo: str


class ImportFromSamiResponse(BaseModel):
    creados: int
    yaInscriptos: int
    errores: List[ImportFromSamiErrorItem]


def _resolve_personal_and_emergency_phones(
    person: PersonModel,
) -> Tuple[Optional[str], Optional[str]]:
    """Strictly separate personal phone from emergency/tutor phone (NEVER fallback)."""
    tel_emerg = sanitize_phone(person.tutor_telefono)
    tel_personal = sanitize_phone(getattr(person, "telefono_personal", None))
    return tel_personal, tel_emerg


def _normalize_name_tokens(raw: str) -> str:
    nfd = unicodedata.normalize("NFD", raw or "")
    no_accents = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[,.;:]+", " ", no_accents.lower())
    tokens = sorted(t for t in cleaned.split() if t)
    return " ".join(tokens)


def _resolve_sami_import_role(raw_role: str) -> RolEvento:
    normalized = raw_role.strip().upper()
    if normalized == "PROFE":
        return RolEvento.PROFE
    return RolEvento.ACAMPANTE


@router.get(
    "/{event_id}/sami-candidates",
    response_model=SamiCandidatesProxyResponse,
    summary="Consultar candidatos en SAMI y cruzarlos con inscriptos del campamento",
)
async def list_sami_candidates_for_event(
    event_id: int,
    ministerioId: Optional[str] = Query(default=None),
    edadMin: Optional[int] = Query(default=None, ge=0, le=120),
    edadMax: Optional[int] = Query(default=None, ge=0, le=120),
    q: Optional[str] = Query(default=None, max_length=120),
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> SamiCandidatesProxyResponse:
    await event_service.assert_can_manage_event(event_id, current_user)

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not sami_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Integración con SAMI no configurada en el servidor "
                "(falta SAMI_API_URL o ECOSISTEMA_API_KEY)."
            ),
        )

    params: Dict[str, Any] = {}
    if ministerioId:
        params["ministerioId"] = ministerioId
    if edadMin is not None:
        params["edadMin"] = edadMin
    if edadMax is not None:
        params["edadMax"] = edadMax
    if q:
        params["q"] = q

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{sami_url}/api/v1/integracion/saac/personas",
                params=params,
                headers={"X-Ecosistema-Key": api_key},
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"No se pudo conectar con SAMI ({sami_url}). Verificá que el servicio esté activo.",
        ) from exc

    if resp.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"SAMI respondió con error HTTP {resp.status_code} al consultar candidatos.",
        )

    sami_data = resp.json()
    enrolled_rows = (
        await session.execute(
            select(
                PersonModel.sami_persona_id,
                PersonModel.dni,
                PersonModel.nombre_completo,
            )
            .join(EnrollmentModel, EnrollmentModel.persona_id == PersonModel.id)
            .where(
                EnrollmentModel.evento_id == event_id,
                EnrollmentModel.estado_inscripcion
                != EstadoInscripcion.CANCELADA.value,
            )
        )
    ).all()
    enrolled_sami_ids = {
        str(row[0]).strip() for row in enrolled_rows if row[0]
    }
    enrolled_dnis = {
        re.sub(r"\D", "", row[1]) for row in enrolled_rows if row[1]
    }
    enrolled_names = {
        _normalize_name_tokens(row[2]) for row in enrolled_rows if row[2]
    }

    items: List[SamiCandidateItemResponse] = []
    for raw_item in sami_data.get("items", []):
        sami_persona_id = str(raw_item.get("samiPersonaId") or "").strip()
        dni_clean = re.sub(r"\D", "", str(raw_item.get("dni") or "")) or None
        nombre_completo = str(raw_item.get("nombreCompleto") or "").strip()
        if not nombre_completo:
            continue
        name_key = _normalize_name_tokens(nombre_completo)
        ya_inscripto = (
            (bool(sami_persona_id) and sami_persona_id in enrolled_sami_ids)
            or (bool(dni_clean) and dni_clean in enrolled_dnis)
            or (bool(name_key) and name_key in enrolled_names)
        )
        items.append(
            SamiCandidateItemResponse(
                samiPersonaId=str(raw_item.get("samiPersonaId") or ""),
                dni=dni_clean,
                tieneDni=(
                    bool(raw_item.get("tieneDni"))
                    if "tieneDni" in raw_item
                    else dni_clean is not None
                ),
                nombre=raw_item.get("nombre"),
                apellido=raw_item.get("apellido"),
                nombreCompleto=nombre_completo,
                fechaNacimiento=raw_item.get("fechaNacimiento"),
                edad=raw_item.get("edad"),
                sexo=raw_item.get("sexo"),
                telefono=raw_item.get("telefono"),
                email=raw_item.get("email"),
                domicilio=raw_item.get("domicilio"),
                tutorNombre=raw_item.get("tutorNombre"),
                telefonoEmergencia=(
                    raw_item.get("telefonoEmergencia")
                    or raw_item.get("tutorTelefono")
                ),
                tutorTelefono=(
                    raw_item.get("tutorTelefono")
                    or raw_item.get("telefonoEmergencia")
                ),
                estadoEclesiastico=str(raw_item.get("estadoEclesiastico") or ""),
                ministerios=[
                    SamiFilterOptionResponse(
                        id=str(m.get("id") or ""),
                        nombre=str(m.get("nombre") or ""),
                    )
                    for m in (raw_item.get("ministerios") or [])
                    if isinstance(m, dict)
                ],
                celula=(
                    SamiFilterOptionResponse(
                        id=str(raw_item["celula"].get("id") or ""),
                        nombre=str(raw_item["celula"].get("nombre") or ""),
                    )
                    if isinstance(raw_item.get("celula"), dict)
                    else None
                ),
                yaInscriptoEnEvento=ya_inscripto,
            )
        )

    raw_filtros = sami_data.get("filtrosDisponibles")
    filtros_disp = (
        SamiFiltrosDisponiblesResponse(
            ministerios=[
                SamiFilterOptionResponse(
                    id=str(m.get("id") or ""), nombre=str(m.get("nombre") or "")
                )
                for m in (raw_filtros.get("ministerios") or [])
                if isinstance(m, dict)
            ],
            celulas=[
                SamiFilterOptionResponse(
                    id=str(c.get("id") or ""), nombre=str(c.get("nombre") or "")
                )
                for c in (raw_filtros.get("celulas") or [])
                if isinstance(c, dict)
            ],
            estados=[str(e) for e in (raw_filtros.get("estados") or [])],
        )
        if isinstance(raw_filtros, dict)
        else None
    )

    return SamiCandidatesProxyResponse(
        iglesiaId=sami_data.get("iglesiaId"),
        generadoEn=str(sami_data.get("generadoEn") or ""),
        total=len(items),
        omitidosSinDni=int(sami_data.get("omitidosSinDni") or 0),
        filtrosDisponibles=filtros_disp,
        items=items,
    )


@router.post(
    "/{event_id}/import-from-sami",
    response_model=ImportFromSamiResponse,
    status_code=status.HTTP_200_OK,
    summary="Importar candidatos seleccionados desde SAMI hacia el campamento (idempotente por DNI)",
)
async def import_from_sami(
    event_id: int,
    payload: ImportFromSamiRequest,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ImportFromSamiResponse:
    await event_service.assert_can_manage_event(event_id, current_user)

    event = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(f"No se encontró el evento con id={event_id}.")

    rol_evento = _resolve_sami_import_role(payload.role)
    tarifa = (
        payload.tarifa_asignada
        if payload.tarifa_asignada is not None
        else calculate_role_tariff(rol_evento, event.costo_base, event.costo_profe)
    )
    estado_pago = (
        EstadoPago.COMPLETAMENTE_PAGO.value
        if tarifa <= ZERO
        else EstadoPago.SIN_SALDO_A_FAVOR.value
    )

    creados = 0
    ya_inscriptos = 0
    errores: List[ImportFromSamiErrorItem] = []

    for item in payload.personas:
        sami_id_clean = (item.samiPersonaId or "").strip() or None
        dni_clean = re.sub(r"\D", "", item.dni or "")
        if not dni_clean:
            if sami_id_clean:
                dni_clean = f"SAMI-{re.sub(r'[^a-zA-Z0-9]', '', sami_id_clean)[:14]}"
            else:
                errores.append(
                    ImportFromSamiErrorItem(
                        dni=item.dni or "",
                        motivo="Sin DNI ni identificador de SAMI.",
                    )
                )
                continue

        person: Optional[PersonModel] = None
        if sami_id_clean:
            person = (
                await session.execute(
                    select(PersonModel).where(
                        PersonModel.sami_persona_id == sami_id_clean
                    )
                )
            ).scalar_one_or_none()
        if person is None:
            person = (
                await session.execute(
                    select(PersonModel).where(PersonModel.dni == dni_clean)
                )
            ).scalar_one_or_none()

        incoming_personal_tel = sanitize_phone(item.telefono)
        incoming_tutor_tel = sanitize_phone(
            item.telefonoEmergencia or item.tutorTelefono
        )
        incoming_domicilio = (item.domicilio or "").strip()[:255] or None
        incoming_tutor_nombre = (item.tutorNombre or "").strip()[:200] or None
        fb_ap, fb_nom = split_spanish_full_name(item.nombreCompleto)
        incoming_ap = ((item.apellido or "").strip() or fb_ap)[:120] or None
        incoming_nom = ((item.nombre or "").strip() or fb_nom)[:120] or None

        if person is None:
            parsed_dob = date(2000, 1, 1)
            if item.fechaNacimiento:
                try:
                    parsed_dob = date.fromisoformat(item.fechaNacimiento.strip())
                except ValueError:
                    pass
            sexo_raw = (item.sexo or "").strip().upper()
            sexo_val = sexo_raw if sexo_raw in ("M", "F") else "M"
            full_name = compose_full_name(
                incoming_ap, incoming_nom, item.nombreCompleto
            )[:200]

            person = PersonModel(
                sami_persona_id=sami_id_clean,
                dni=dni_clean,
                apellido=incoming_ap,
                nombre=incoming_nom,
                nombre_completo=full_name,
                fecha_nacimiento=parsed_dob,
                sexo=sexo_val,
                direccion=incoming_domicilio,
                tutor_nombre=incoming_tutor_nombre,
                tutor_telefono=incoming_tutor_tel[:50] if incoming_tutor_tel else None,
                telefono_personal=incoming_personal_tel[:50] if incoming_personal_tel else None,
            )
            session.add(person)
            await session.flush()
        else:
            # Non-destructive enrichment: only fill missing/empty local fields
            if sami_id_clean and person.sami_persona_id != sami_id_clean:
                person.sami_persona_id = sami_id_clean
            if not (person.apellido or "").strip() and incoming_ap:
                person.apellido = incoming_ap
            if not (person.nombre or "").strip() and incoming_nom:
                person.nombre = incoming_nom
            if not (person.direccion or "").strip() and incoming_domicilio:
                person.direccion = incoming_domicilio
            if not (person.tutor_nombre or "").strip() and incoming_tutor_nombre:
                person.tutor_nombre = incoming_tutor_nombre
            if not (person.tutor_telefono or "").strip() and incoming_tutor_tel:
                person.tutor_telefono = incoming_tutor_tel[:50]
            if not (getattr(person, "telefono_personal", None) or "").strip() and incoming_personal_tel:
                person.telefono_personal = incoming_personal_tel[:50]

        existing_enrollment = (
            await session.execute(
                select(EnrollmentModel.id).where(
                    EnrollmentModel.evento_id == event_id,
                    EnrollmentModel.persona_id == person.id,
                )
            )
        ).scalar_one_or_none()

        if existing_enrollment is not None:
            ya_inscriptos += 1
            continue

        enrollment = EnrollmentModel(
            evento_id=event_id,
            persona_id=person.id,
            rol_evento=rol_evento.value,
            estado_inscripcion=EstadoInscripcion.PENDIENTE.value,
            estado_pago=estado_pago,
            tarifa_asignada=tarifa,
        )
        session.add(enrollment)
        creados += 1

    await session.commit()
    return ImportFromSamiResponse(
        creados=creados,
        yaInscriptos=ya_inscriptos,
        errores=errores,
    )


class SamiConflictField(BaseModel):
    field: str
    label: str
    samiValue: str
    saacValue: str


class SamiVisitantePreviewItem(BaseModel):
    inscripcionId: int
    personaId: int
    dni: str
    nombre: Optional[str] = None
    apellido: Optional[str] = None
    nombreCompleto: str
    fechaNacimiento: Optional[str] = None
    edad: Optional[int] = None
    sexo: Optional[str] = None
    telefono: Optional[str] = None
    domicilio: Optional[str] = None
    tutorNombre: Optional[str] = None
    telefonoEmergencia: Optional[str] = None
    tutorTelefono: Optional[str] = None
    rolEvento: str
    yaExisteEnSami: bool = False
    estadoSami: str = "NUEVO"
    samiPersonaIdSugerido: Optional[str] = None
    samiNombreSugerido: Optional[str] = None
    samiCurrentData: Optional[Dict[str, Optional[str]]] = None
    conflicts: List[SamiConflictField] = Field(default_factory=list)


class SamiVisitantesPreviewResponse(BaseModel):
    eventId: str
    eventName: str
    totalInscriptos: int
    nuevosEnSami: int
    posiblesCoincidencias: int = 0
    yaExistenEnSami: int
    omitidosSinDni: int
    items: List[SamiVisitantePreviewItem]


class SyncVisitanteSeleccionInput(BaseModel):
    dni: str
    accion: Optional[str] = None
    samiPersonaId: Optional[str] = None


class SyncVisitantesToSamiRequest(BaseModel):
    dnis: List[str] = Field(default_factory=list, max_length=2000)
    personIds: List[int] = Field(default_factory=list, max_length=2000)
    inscripcionIds: List[int] = Field(default_factory=list, max_length=2000)
    fieldsToSync: Optional[List[str]] = None
    allowOverwrite: bool = False
    registerParticipation: bool = False
    selecciones: List[SyncVisitanteSeleccionInput] = Field(
        default_factory=list, max_length=2000
    )


class SyncVisitantesDetalleItem(BaseModel):
    dni: str
    accion: str
    samiPersonaId: Optional[str] = None


class SyncVisitantesToSamiResponse(BaseModel):
    creadosComoVisitante: int
    yaExistianPorDni: int
    vinculados: int = 0
    omitidos: int
    detalle: List[SyncVisitantesDetalleItem] = Field(default_factory=list)


@router.get(
    "/{event_id}/sami-visitantes-preview",
    response_model=SamiVisitantesPreviewResponse,
    summary="Previsualizar inscriptos del campamento cruzados contra SAMI (nuevos vs existentes)",
)
async def preview_sami_visitantes(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> SamiVisitantesPreviewResponse:
    await event_service.assert_can_manage_event(event_id, current_user)

    event = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(f"No se encontró el evento con id={event_id}.")

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not sami_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Integración con SAMI no configurada en el servidor "
                "(falta SAMI_API_URL o ECOSISTEMA_API_KEY)."
            ),
        )

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{sami_url}/api/v1/integracion/saac/personas",
                headers={"X-Ecosistema-Key": api_key},
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"No se pudo conectar con SAMI ({sami_url}). Verificá que el servicio esté activo.",
        ) from exc

    if resp.status_code != status.HTTP_200_OK:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"SAMI respondió con error HTTP {resp.status_code} al consultar el padrón.",
        )

    sami_data = resp.json()
    sami_items = sami_data.get("items", [])
    sami_by_id: Dict[str, Dict[str, Any]] = {}
    sami_ids: set[str] = set()
    sami_by_dni: Dict[str, Dict[str, Any]] = {}
    sami_id_by_dni: Dict[str, str] = {}
    for item in sami_items:
        s_pid = str(item.get("samiPersonaId") or "").strip()
        if s_pid:
            sami_ids.add(s_pid)
            sami_by_id[s_pid] = item
        s_dni = re.sub(r"\D", "", str(item.get("dni") or ""))
        if s_dni and s_pid and s_dni not in sami_id_by_dni:
            sami_id_by_dni[s_dni] = s_pid
            sami_by_dni[s_dni] = item
    sami_dnis = set(sami_id_by_dni.keys())
    sami_by_name: Dict[str, Dict[str, Any]] = {}
    for s_item in sami_items:
        n_key = _normalize_name_tokens(str(s_item.get("nombreCompleto") or ""))
        if n_key and n_key not in sami_by_name:
            sami_by_name[n_key] = s_item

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
    omitidos_sin_dni = 0
    nuevos = 0
    posibles = 0
    existentes = 0
    backfilled_sami_ids = False
    items: List[SamiVisitantePreviewItem] = []

    for enr in enrollments:
        person = enr.persona
        if person is None:
            continue
        dni_clean = re.sub(r"\D", "", person.dni or "")
        if not dni_clean:
            omitidos_sin_dni += 1
            continue
        if dni_clean in seen_dnis:
            continue
        seen_dnis.add(dni_clean)

        person_sami_id = (person.sami_persona_id or "").strip()
        ya_existe = (bool(person_sami_id) and person_sami_id in sami_ids) or (
            dni_clean in sami_dnis
        )
        if not person_sami_id and dni_clean in sami_id_by_dni:
            person.sami_persona_id = sami_id_by_dni[dni_clean]
            backfilled_sami_ids = True
        estado_sami = "NUEVO"
        sami_id_sug: Optional[str] = None
        sami_nombre_sug: Optional[str] = None
        matched_sami_item: Optional[Dict[str, Any]] = None

        if ya_existe:
            estado_sami = "YA_EXISTE"
            existentes += 1
            if person_sami_id and person_sami_id in sami_by_id:
                matched_sami_item = sami_by_id[person_sami_id]
            elif dni_clean in sami_by_dni:
                matched_sami_item = sami_by_dni[dni_clean]
            if matched_sami_item is not None:
                sami_id_sug = str(matched_sami_item.get("samiPersonaId") or "") or None
                sami_nombre_sug = str(matched_sami_item.get("nombreCompleto") or "") or None
        else:
            name_key = _normalize_name_tokens(person.nombre_completo)
            match_sami = sami_by_name.get(name_key) if name_key else None
            if match_sami is not None:
                estado_sami = "POSIBLE_COINCIDENCIA"
                matched_sami_item = match_sami
                sami_id_sug = str(match_sami.get("samiPersonaId") or "") or None
                sami_nombre_sug = str(match_sami.get("nombreCompleto") or "") or None
                posibles += 1
            else:
                nuevos += 1

        sexo_raw = (person.sexo or "").strip().upper()
        sexo_norm = sexo_raw if sexo_raw in ("M", "F") else None
        edad_calc: Optional[int] = None
        if person.fecha_nacimiento:
            today = date.today()
            edad_calc = (
                today.year
                - person.fecha_nacimiento.year
                - (
                    (today.month, today.day)
                    < (person.fecha_nacimiento.month, person.fecha_nacimiento.day)
                )
            )

        fb_ap, fb_nom = split_spanish_full_name(person.nombre_completo)
        p_ap = (person.apellido or fb_ap).strip() or None
        p_nom = (person.nombre or fb_nom).strip() or None
        saac_tel_personal, saac_tel_emerg = _resolve_personal_and_emergency_phones(person)
        saac_dob = person.fecha_nacimiento.isoformat() if person.fecha_nacimiento else None
        saac_dom = (person.direccion or "").strip() or None
        saac_tutor = (person.tutor_nombre or "").strip() or None
        saac_full = person.nombre_completo.strip()

        sami_current: Optional[Dict[str, Optional[str]]] = None
        conflicts: List[SamiConflictField] = []
        if matched_sami_item is not None:
            s_tel = sanitize_phone(matched_sami_item.get("telefono"))
            s_tel_em = sanitize_phone(
                matched_sami_item.get("telefonoEmergencia")
                or matched_sami_item.get("tutorTelefono")
            )
            s_dob = str(matched_sami_item.get("fechaNacimiento") or "").strip() or None
            s_sex_raw = str(matched_sami_item.get("sexo") or "").strip().upper()
            s_sex = s_sex_raw if s_sex_raw in ("M", "F") else None
            s_dom = str(matched_sami_item.get("domicilio") or "").strip() or None
            s_tutor = str(matched_sami_item.get("tutorNombre") or "").strip() or None
            s_full = str(matched_sami_item.get("nombreCompleto") or "").strip() or None

            sami_current = {
                "nombreCompleto": s_full,
                "fechaNacimiento": s_dob,
                "sexo": s_sex,
                "telefono": s_tel,
                "domicilio": s_dom,
                "tutorNombre": s_tutor,
                "telefonoEmergencia": s_tel_em,
            }

            def _cmp(
                field: str,
                label: str,
                s_val: Optional[str],
                a_val: Optional[str],
                is_name: bool = False,
                is_phone: bool = False,
            ) -> None:
                if not s_val or not a_val:
                    return
                if is_name:
                    if _normalize_name_tokens(s_val) == _normalize_name_tokens(a_val):
                        return
                elif is_phone:
                    s_wa = format_whatsapp_url(s_val)
                    a_wa = format_whatsapp_url(a_val)
                    if s_wa and a_wa and s_wa == a_wa:
                        return
                    if s_val.strip().lower() == a_val.strip().lower():
                        return
                elif s_val.strip().lower() == a_val.strip().lower():
                    return
                conflicts.append(
                    SamiConflictField(
                        field=field,
                        label=label,
                        samiValue=s_val,
                        saacValue=a_val,
                    )
                )

            _cmp("nombreApellido", "Nombre y Apellido", s_full, saac_full, is_name=True)
            _cmp("fechaNacimiento", "Fecha de nacimiento", s_dob, saac_dob)
            _cmp("sexo", "Sexo", s_sex, sexo_norm)
            _cmp("telefono", "Teléfono personal", s_tel, saac_tel_personal, is_phone=True)
            _cmp("domicilio", "Domicilio", s_dom, saac_dom)
            _cmp("tutorNombre", "Padre / Madre / Tutor", s_tutor, saac_tutor)
            _cmp("telefonoEmergencia", "Teléfono de emergencia (Tutor)", s_tel_em, saac_tel_emerg, is_phone=True)

        items.append(
            SamiVisitantePreviewItem(
                inscripcionId=enr.id,
                personaId=person.id,
                dni=dni_clean,
                nombre=p_nom,
                apellido=p_ap,
                nombreCompleto=saac_full,
                fechaNacimiento=saac_dob,
                edad=edad_calc,
                sexo=sexo_norm,
                telefono=saac_tel_personal,
                domicilio=saac_dom,
                tutorNombre=saac_tutor,
                telefonoEmergencia=saac_tel_emerg,
                tutorTelefono=saac_tel_emerg,
                rolEvento=enr.rol_evento,
                yaExisteEnSami=ya_existe,
                estadoSami=estado_sami,
                samiPersonaIdSugerido=sami_id_sug,
                samiNombreSugerido=sami_nombre_sug,
                samiCurrentData=sami_current,
                conflicts=conflicts,
            )
        )

    if backfilled_sami_ids:
        await session.commit()

    return SamiVisitantesPreviewResponse(
        eventId=str(event.id),
        eventName=event.nombre,
        totalInscriptos=len(items),
        nuevosEnSami=nuevos,
        posiblesCoincidencias=posibles,
        yaExistenEnSami=existentes,
        omitidosSinDni=omitidos_sin_dni,
        items=items,
    )


@router.post(
    "/{event_id}/sync-visitantes-to-sami",
    response_model=SyncVisitantesToSamiResponse,
    status_code=status.HTTP_200_OK,
    summary="Enviar inscriptos seleccionados hacia SAMI como Visitantes",
)
async def sync_visitantes_to_sami(
    event_id: int,
    payload: SyncVisitantesToSamiRequest,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> SyncVisitantesToSamiResponse:
    await event_service.assert_can_manage_event(event_id, current_user)

    event = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(f"No se encontró el evento con id={event_id}.")

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not sami_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Integración con SAMI no configurada en el servidor "
                "(falta SAMI_API_URL o ECOSISTEMA_API_KEY)."
            ),
        )

    seleccion_by_dni: Dict[str, SyncVisitanteSeleccionInput] = {
        re.sub(r"\D", "", s.dni): s
        for s in payload.selecciones
        if re.sub(r"\D", "", s.dni)
    }
    target_dnis = {
        re.sub(r"\D", "", d) for d in payload.dnis if re.sub(r"\D", "", d)
    } | set(seleccion_by_dni.keys())
    target_ids = set(payload.inscripcionIds)
    target_person_ids = set(payload.personIds)
    if not target_dnis and not target_ids and not target_person_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debés seleccionar al menos un participante para enviar a SAMI.",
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

    personas_payload: List[Dict[str, Any]] = []
    persons_by_dni: Dict[str, PersonModel] = {}
    seen_dnis: set[str] = set()
    for enr in enrollments:
        person = enr.persona
        if person is None:
            continue
        dni_clean = re.sub(r"\D", "", person.dni or "")
        if not dni_clean or dni_clean in seen_dnis:
            continue
        matched_filter = False
        if target_dnis and dni_clean in target_dnis:
            matched_filter = True
        if target_ids and enr.id in target_ids:
            matched_filter = True
        if target_person_ids and person.id in target_person_ids:
            matched_filter = True
        if not matched_filter:
            continue

        seen_dnis.add(dni_clean)
        persons_by_dni[dni_clean] = person
        sexo_raw = (person.sexo or "").strip().upper()
        sexo_norm = sexo_raw if sexo_raw in ("M", "F") else None
        sel = seleccion_by_dni.get(dni_clean)
        fb_ap, fb_nom = split_spanish_full_name(person.nombre_completo)
        p_ap = (person.apellido or fb_ap).strip() or None
        p_nom = (person.nombre or fb_nom).strip() or None
        saac_tel_personal, saac_tel_emerg = _resolve_personal_and_emergency_phones(person)
        entry: Dict[str, Any] = {
            "dni": dni_clean,
            "nombre": p_nom,
            "apellido": p_ap,
            "nombreCompleto": person.nombre_completo.strip(),
            "fechaNacimiento": (
                person.fecha_nacimiento.isoformat()
                if person.fecha_nacimiento
                else None
            ),
            "sexo": sexo_norm,
            "domicilio": person.direccion or None,
            "tutorNombre": person.tutor_nombre or None,
            "telefonoEmergencia": saac_tel_emerg,
            "tutorTelefono": saac_tel_emerg,
        }
        if saac_tel_personal:
            entry["telefono"] = saac_tel_personal
        if person.sami_persona_id:
            entry["samiPersonaId"] = person.sami_persona_id
        if sel is not None:
            if sel.accion:
                entry["accion"] = sel.accion
            if sel.samiPersonaId:
                entry["samiPersonaId"] = sel.samiPersonaId
        personas_payload.append(entry)

    sami_payload: Dict[str, Any] = {
        "eventId": str(event.id),
        "eventName": event.nombre,
        "allowOverwrite": bool(payload.allowOverwrite),
        "personas": personas_payload,
    }
    if payload.fieldsToSync is not None:
        sami_payload["fieldsToSync"] = payload.fieldsToSync

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{sami_url}/api/v1/integracion/saac/visitantes",
                json=sami_payload,
                headers={"X-Ecosistema-Key": api_key},
            )
    except httpx.ReadTimeout as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=(
                "SAMI tardó más de 60 segundos en responder. "
                "La sincronización pudo haberse procesado en segundo plano; "
                "volvé a abrir el modal para verificar el estado actualizado."
            ),
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"No se pudo conectar con SAMI ({sami_url}). Verificá que el servicio esté activo.",
        ) from exc

    if resp.status_code not in (status.HTTP_200_OK, status.HTTP_201_CREATED):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"SAMI respondió con error HTTP {resp.status_code} al sincronizar visitantes.",
        )

    data = resp.json()
    detalle_items: List[SyncVisitantesDetalleItem] = []
    updated_sami_ids = False
    for d in data.get("detalle", []):
        d_dni = re.sub(r"\D", "", str(d.get("dni") or ""))
        sami_pid = str(d.get("samiPersonaId") or "").strip() or None
        if sami_pid and d_dni in persons_by_dni:
            target_person = persons_by_dni[d_dni]
            if target_person.sami_persona_id != sami_pid:
                target_person.sami_persona_id = sami_pid
                updated_sami_ids = True
        detalle_items.append(
            SyncVisitantesDetalleItem(
                dni=str(d.get("dni") or ""),
                accion=str(d.get("accion") or ""),
                samiPersonaId=sami_pid,
            )
        )

    if updated_sami_ids:
        await session.commit()

    return SyncVisitantesToSamiResponse(
        creadosComoVisitante=int(data.get("creadosComoVisitante") or 0),
        yaExistianPorDni=int(data.get("yaExistianPorDni") or 0),
        vinculados=int(data.get("vinculados") or 0),
        omitidos=int(data.get("omitidos") or 0),
        detalle=detalle_items,
    )


class RegisterSamiParticipationsResponse(BaseModel):
    registrados: int
    yaRegistrados: int
    omitidosSinVinculo: int
    totalEnviados: int
    datosCompletados: int = 0


@router.post(
    "/{event_id}/register-sami-participations",
    response_model=RegisterSamiParticipationsResponse,
    status_code=status.HTTP_200_OK,
    summary="Registrar participación post-campamento de inscriptos vinculados en SAMI",
)
async def register_sami_participations(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> RegisterSamiParticipationsResponse:
    await event_service.assert_can_manage_event(event_id, current_user)

    event = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(f"No se encontró el evento con id={event_id}.")

    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    if not sami_url or not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Integración con SAMI no configurada en el servidor "
                "(falta SAMI_API_URL o ECOSISTEMA_API_KEY)."
            ),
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

    participantes_payload: List[Dict[str, Any]] = []
    omitidos_sin_vinculo = 0
    seen_sami_ids: set[str] = set()
    for enr in enrollments:
        person = enr.persona
        if person is None:
            continue
        sami_pid = (person.sami_persona_id or "").strip()
        if not sami_pid:
            omitidos_sin_vinculo += 1
            continue
        if sami_pid in seen_sami_ids:
            continue
        seen_sami_ids.add(sami_pid)
        p_tel_personal, p_tel_emerg = _resolve_personal_and_emergency_phones(person)
        part_entry: Dict[str, Any] = {
            "samiPersonaId": sami_pid,
            "rolEnEvento": enr.rol_evento,
            "domicilio": person.direccion or None,
            "tutorNombre": person.tutor_nombre or None,
            "telefonoEmergencia": p_tel_emerg,
            "fechaNacimiento": (
                person.fecha_nacimiento.isoformat()
                if person.fecha_nacimiento
                else None
            ),
        }
        if p_tel_personal:
            part_entry["telefono"] = p_tel_personal
        participantes_payload.append(part_entry)

    if not participantes_payload:
        return RegisterSamiParticipationsResponse(
            registrados=0,
            yaRegistrados=0,
            omitidosSinVinculo=omitidos_sin_vinculo,
            totalEnviados=0,
            datosCompletados=0,
        )

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{sami_url}/api/v1/integracion/saac/participaciones",
                json={
                    "eventoNombre": event.nombre,
                    "fechaInicio": event.fecha_inicio.isoformat(),
                    "fechaFin": event.fecha_fin.isoformat(),
                    "participantes": participantes_payload,
                },
                headers={"X-Ecosistema-Key": api_key},
            )
    except httpx.ReadTimeout as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=(
                "SAMI tardó más de 60 segundos en responder al registrar participaciones."
            ),
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"No se pudo conectar con SAMI ({sami_url}). Verificá que el servicio esté activo.",
        ) from exc

    if resp.status_code not in (status.HTTP_200_OK, status.HTTP_201_CREATED):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"SAMI respondió con error HTTP {resp.status_code} al registrar participaciones.",
        )

    data = resp.json()
    return RegisterSamiParticipationsResponse(
        registrados=int(data.get("registrados") or 0),
        yaRegistrados=int(data.get("yaRegistrados") or 0),
        omitidosSinVinculo=omitidos_sin_vinculo,
        totalEnviados=len(participantes_payload),
        datosCompletados=int(data.get("datosCompletados") or 0),
    )
