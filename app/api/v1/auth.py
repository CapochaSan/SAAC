from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm

from app.api.dependencies import get_auth_service, get_current_user, require_roles
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.schemas.auth import (
    GoogleLoginRequest,
    LoginRequest,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Autenticación y RBAC"])


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Iniciar sesión (JSON) y obtener token JWT",
)
async def login(
    credentials: LoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    access_token, expires_in, user = await auth_service.authenticate_and_issue_token(
        username=credentials.username,
        password=credentials.password,
    )
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/google",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Iniciar sesión o registrarse con Google (OAuth 2.0 ID Token)",
)
async def login_with_google(
    payload: GoogleLoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    (
        access_token,
        expires_in,
        user,
        is_new_user,
    ) = await auth_service.authenticate_with_google(payload.id_token)
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        is_new_user=is_new_user,
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/token",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Obtener token JWT mediante OAuth2 Password Flow (Swagger UI)",
)
async def login_oauth2_form(
    form_data: OAuth2PasswordRequestForm = Depends(),
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    access_token, expires_in, user = await auth_service.authenticate_and_issue_token(
        username=form_data.username,
        password=form_data.password,
    )
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Obtener perfil y roles del usuario autenticado",
)
async def read_current_user(
    current_user: UserEntity = Depends(get_current_user),
) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear usuario con soporte multi-rol (solo Admin)",
)
async def create_user(
    payload: UserCreate,
    auth_service: AuthService = Depends(get_auth_service),
    _: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> UserResponse:
    created = await auth_service.register_user(payload)
    return UserResponse.model_validate(created)
