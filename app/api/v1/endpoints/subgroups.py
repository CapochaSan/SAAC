from fastapi import APIRouter, Depends, Path, status

from app.api.dependencies import (
    get_current_user,
    get_subgroup_service,
    require_subgroup_logistics,
)
from app.core.exceptions import DomainValidationError
from app.domain.entities import UserEntity
from app.domain.enums import TipoGrupo
from app.schemas.subgroups import (
    EventSubgroupsResponse,
    GroupAssignmentResponse,
    SubgroupAssignRequest,
    SubgroupAssignResponse,
    SubgroupSummaryResponse,
    SubgroupUnassignRequest,
    SubgroupUnassignResponse,
    TeamRenameRequest,
    TeamRenameResponse,
    normalize_tipo_grupo,
)
from app.services.subgroup_service import SubgroupService

router = APIRouter(tags=["Sub-grupos Multidimensionales"])


@router.post(
    "/events/{event_id}/subgroups/assign",
    response_model=SubgroupAssignResponse,
    status_code=status.HTTP_200_OK,
    summary="Asignación individual o masiva a sub-grupos (Equipos, Habitaciones, Devocionales, Servicio)",
)
async def assign_event_subgroups(
    event_id: int,
    payload: SubgroupAssignRequest,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> SubgroupAssignResponse:
    assert payload.asignaciones is not None
    saved = await subgroup_service.assign_subgroups(
        event_id, payload.asignaciones
    )
    return SubgroupAssignResponse(
        evento_id=event_id,
        total_asignados=len(saved),
        asignaciones=[
            GroupAssignmentResponse.model_validate(item) for item in saved
        ],
    )


@router.post(
    "/events/{event_id}/subgroups/unassign",
    response_model=SubgroupUnassignResponse,
    status_code=status.HTTP_200_OK,
    summary="Quitar uno o varios participantes de su sub-grupo en una dimensión (volver a Sin Asignar)",
)
async def unassign_event_subgroups(
    event_id: int,
    payload: SubgroupUnassignRequest,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> SubgroupUnassignResponse:
    removed_ids = await subgroup_service.unassign_subgroups(
        event_id=event_id,
        tipo_grupo=payload.tipo_grupo,
        inscripcion_ids=payload.inscripcion_ids,
    )
    return SubgroupUnassignResponse(
        evento_id=event_id,
        tipo_grupo=payload.tipo_grupo,
        total_removidos=len(removed_ids),
        inscripcion_ids=removed_ids,
    )


@router.get(
    "/events/{event_id}/subgroups/{tipo_grupo}",
    response_model=EventSubgroupsResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar sub-grupos conformados con integrantes, capitanes y balance de géneros",
)
async def list_event_subgroups(
    event_id: int,
    tipo_grupo: str = Path(
        ...,
        description="Dimensión: EQUIPO_COMPETICION, HABITACION, DEVOCIONAL o CUADRANTE_SERVICIO.",
    ),
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(get_current_user),
) -> EventSubgroupsResponse:
    normalized = normalize_tipo_grupo(tipo_grupo)
    if not isinstance(normalized, TipoGrupo):
        allowed = ", ".join(t.value for t in TipoGrupo)
        raise DomainValidationError(
            f"tipo_grupo '{tipo_grupo}' inválido. Valores permitidos: {allowed}."
        )

    groups = await subgroup_service.list_subgroups_by_type(
        event_id, normalized
    )
    total_integrantes = sum(g.total_integrantes for g in groups)
    return EventSubgroupsResponse(
        evento_id=event_id,
        tipo_grupo=normalized,
        total_grupos=len(groups),
        total_integrantes=total_integrantes,
        grupos=[SubgroupSummaryResponse.model_validate(g) for g in groups],
    )


@router.put(
    "/events/{event_id}/subgroups/teams/{team_id}",
    response_model=TeamRenameResponse,
    status_code=status.HTTP_200_OK,
    summary="Renombrar un equipo de competición (ej. 'Equipo 1' -> 'Los Leones')",
)
async def rename_competition_team(
    event_id: int,
    team_id: str = Path(
        ...,
        description="Nombre actual del equipo (URL-encoded) o ID de una asignación perteneciente al equipo.",
    ),
    payload: TeamRenameRequest = ...,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TeamRenameResponse:
    old_name, new_name, updated_count, color = await subgroup_service.rename_team(
        event_id=event_id,
        team_id=team_id,
        nuevo_nombre=payload.nuevo_nombre,
        color=payload.color,
    )
    return TeamRenameResponse(
        evento_id=event_id,
        nombre_anterior=old_name,
        nombre_nuevo=new_name,
        color=color,
        integrantes_actualizados=updated_count,
    )


@router.put(
    "/events/{event_id}/subgroups/{tipo_grupo}/{group_id}",
    response_model=TeamRenameResponse,
    status_code=status.HTTP_200_OK,
    summary="Renombrar (y opcionalmente cambiar color de) cualquier grupo: Equipos, Habitaciones, Devocionales o Servicio",
)
async def rename_any_subgroup(
    event_id: int,
    tipo_grupo: str = Path(
        ...,
        description="Dimensión: EQUIPO_COMPETICION, HABITACION, DEVOCIONAL o CUADRANTE_SERVICIO.",
    ),
    group_id: str = Path(
        ...,
        description="Nombre actual del grupo (URL-encoded) o ID de asignación.",
    ),
    payload: TeamRenameRequest = ...,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TeamRenameResponse:
    normalized = normalize_tipo_grupo(tipo_grupo)
    if not isinstance(normalized, TipoGrupo):
        allowed = ", ".join(t.value for t in TipoGrupo)
        raise DomainValidationError(
            f"tipo_grupo '{tipo_grupo}' inválido. Valores permitidos: {allowed}."
        )
    old_name, new_name, updated_count, color = await subgroup_service.rename_team(
        event_id=event_id,
        team_id=group_id,
        nuevo_nombre=payload.nuevo_nombre,
        tipo_grupo=normalized,
        color=payload.color,
    )
    return TeamRenameResponse(
        evento_id=event_id,
        nombre_anterior=old_name,
        nombre_nuevo=new_name,
        color=color,
        integrantes_actualizados=updated_count,
    )
