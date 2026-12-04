from typing import Optional

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies import get_auth_service, require_roles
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
