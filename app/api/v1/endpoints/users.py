from datetime import datetime, timezone
import time
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel

from app.api.dependencies import get_auth_service, get_current_user, require_roles
from app.core.config import settings
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.schemas.auth import (
    PasswordResetRequest,
    UserCreate,
    UserListResponse,
    UserResponse,
    UserUpdate,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/users", tags=["Administración de Usuarios y RBAC"])


@router.get(
    "",
    response_model=UserListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar usuarios con filtros por rol, estado y búsqueda (solo Admin)",
)
async def list_users(
    role: Optional[RoleName] = Query(
        default=None, description="Filtrar por rol RBAC."
    ),
    activo: Optional[bool] = Query(
        default=None, description="Filtrar por estado activo/inactivo."
    ),
    search: Optional[str] = Query(
        default=None,
        min_length=1,
        max_length=100,
        description="Buscar por nombre, email o username.",
    ),
    auth_service: AuthService = Depends(get_auth_service),
    _: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> UserListResponse:
    users = await auth_service.list_users(
        role=role, activo=activo, search=search
    )
    return UserListResponse(
        total=len(users),
        items=[UserResponse.model_validate(u) for u in users],
    )


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear nuevo usuario y asignar rol(es) RBAC (solo Admin)",
)
async def create_user(
    payload: UserCreate,
    auth_service: AuthService = Depends(get_auth_service),
    _: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> UserResponse:
    created = await auth_service.register_user(payload)
    return UserResponse.model_validate(created)


@router.put(
    "/{user_id}",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Editar usuario, cambiar rol o activar/desactivar acceso (solo Admin)",
)
async def update_user(
    user_id: int,
    payload: UserUpdate,
    auth_service: AuthService = Depends(get_auth_service),
    current_user: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> UserResponse:
    updated = await auth_service.update_user(
        user_id, payload, actor_user_id=current_user.id
    )
    return UserResponse.model_validate(updated)


@router.put(
    "/{user_id}/reset-password",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Blanqueo / reseteo de contraseña por parte del Administrador",
)
async def reset_user_password(
    user_id: int,
    payload: PasswordResetRequest,
    auth_service: AuthService = Depends(get_auth_service),
    _: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> UserResponse:
    updated = await auth_service.reset_user_password(
        user_id, payload.new_password
    )
    return UserResponse.model_validate(updated)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar usuario de forma segura (solo Admin)",
)
async def delete_user(
    user_id: int,
    auth_service: AuthService = Depends(get_auth_service),
    current_user: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> None:
    await auth_service.delete_user(user_id, actor_user_id=current_user.id)


class SamiHealthResponse(BaseModel):
    configured: bool
    reachable: bool
    samiUrl: Optional[str] = None
    statusCode: Optional[int] = None
    latencyMs: Optional[int] = None
    message: str
    checkedAt: str


@router.get(
    "/sami-health",
    response_model=SamiHealthResponse,
    status_code=status.HTTP_200_OK,
    summary="Verificar estado de conexión con SAMI sin exponer credenciales",
)
async def check_sami_health(
    _: UserEntity = Depends(get_current_user),
) -> SamiHealthResponse:
    sami_url = settings.SAMI_API_URL.strip().rstrip("/")
    api_key = settings.ECOSISTEMA_API_KEY.strip()
    checked_at = datetime.now(timezone.utc).isoformat()

    if not sami_url or not api_key:
        return SamiHealthResponse(
            configured=False,
            reachable=False,
            samiUrl=sami_url or None,
            message="Falta configurar SAMI_API_URL o ECOSISTEMA_API_KEY en el backend.",
            checkedAt=checked_at,
        )

    start = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                f"{sami_url}/api/v1/integracion/saac/personas",
                params={"q": "__health_check__"},
                headers={"X-Ecosistema-Key": api_key},
            )
        latency_ms = int((time.perf_counter() - start) * 1000)
        if resp.status_code == 200:
            return SamiHealthResponse(
                configured=True,
                reachable=True,
                samiUrl=sami_url,
                statusCode=resp.status_code,
                latencyMs=latency_ms,
                message="Conexión activa y autenticada con SAMI.",
                checkedAt=checked_at,
            )
        return SamiHealthResponse(
            configured=True,
            reachable=False,
            samiUrl=sami_url,
            statusCode=resp.status_code,
            latencyMs=latency_ms,
            message=f"SAMI respondió con estado HTTP {resp.status_code}.",
            checkedAt=checked_at,
        )
    except httpx.RequestError:
        latency_ms = int((time.perf_counter() - start) * 1000)
        return SamiHealthResponse(
            configured=True,
            reachable=False,
            samiUrl=sami_url,
            latencyMs=latency_ms,
            message="No se pudo conectar con el servidor de SAMI.",
            checkedAt=checked_at,
        )
