from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_auth_service, get_current_user, require_roles
from app.core.config import settings
from app.core.database import get_db_session
from app.core.exceptions import (
    AuthenticationError,
    EntityAlreadyExistsError,
)
from app.core.security import create_access_token, hash_password
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.models.auth_verification import EmailVerificationCodeModel
from app.models.event_access import ExternalInviteModel, UserEventRoleModel
from app.repositories.sqlalchemy.mappers import user_model_to_entity
from app.repositories.sqlalchemy.models import EventModel, RoleModel, UserModel
from app.schemas.auth import (
    ExternalInviteAcceptRequest,
    ExternalInvitePublicInfo,
    GoogleLoginRequest,
    LoginRequest,
    RegisterRequestCodePayload,
    RegisterRequestCodeResponse,
    RegisterVerifyPayload,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.services.auth_service import AuthService
from app.services.email_service import send_verification_code_email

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


class SamiSsoLoginRequest(BaseModel):
    ticket: str = Field(..., min_length=8)


@router.post(
    "/sso-sami",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Iniciar sesión mediante ticket SSO de un solo uso emitido por SAMI",
)
async def login_with_sami_sso(
    payload: SamiSsoLoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    (
        access_token,
        expires_in,
        user,
        is_new_user,
    ) = await auth_service.authenticate_with_sami_sso(payload.ticket)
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


@router.post(
    "/register/request-code",
    response_model=RegisterRequestCodeResponse,
    status_code=status.HTTP_200_OK,
    summary="Solicitar código de verificación por correo para crear cuenta",
)
async def request_registration_code(
    payload: RegisterRequestCodePayload,
    auth_service: AuthService = Depends(get_auth_service),
    session: AsyncSession = Depends(get_db_session),
) -> RegisterRequestCodeResponse:
    email_norm = str(payload.email).strip().lower()
    existing = await auth_service._user_repo.get_by_email(email_norm)
    if existing is not None:
        raise EntityAlreadyExistsError(
            f"Ya existe una cuenta registrada con el correo '{email_norm}'."
        )

    code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    # Mark any previous unused codes for this email as used
    prev_stmt = select(EmailVerificationCodeModel).where(
        EmailVerificationCodeModel.email == email_norm,
        EmailVerificationCodeModel.used.is_(False),
    )
    for prev in (await session.execute(prev_stmt)).scalars().all():
        prev.used = True

    record = EmailVerificationCodeModel(
        email=email_norm,
        code=code,
        nombre_completo=payload.nombre_completo.strip(),
        hashed_password=hash_password(payload.password),
        expires_at=expires_at,
        used=False,
    )
    session.add(record)
    await session.flush()

    sent_via_smtp, mode = await send_verification_code_email(
        to_email=email_norm,
        nombre_completo=payload.nombre_completo.strip(),
        code=code,
    )

    if sent_via_smtp:
        msg = f"Enviamos un código de 6 dígitos a {email_norm}. Revisá tu bandeja de entrada o spam."
        dev_code = None
    else:
        msg = (
            "El servidor de correo SMTP aún no está configurado. "
            "Usá el código de verificación mostrado debajo para completar el registro."
        )
        dev_code = code

    return RegisterRequestCodeResponse(
        message=msg,
        email=email_norm,
        expires_in_minutes=15,
        delivery_mode=mode,
        dev_code=dev_code,
    )


@router.post(
    "/register/verify",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Verificar código enviado por correo y crear cuenta de usuario",
)
async def verify_registration_code(
    payload: RegisterVerifyPayload,
    auth_service: AuthService = Depends(get_auth_service),
    session: AsyncSession = Depends(get_db_session),
) -> TokenResponse:
    email_norm = str(payload.email).strip().lower()
    cleaned_code = payload.code.strip()

    stmt = (
        select(EmailVerificationCodeModel)
        .where(
            EmailVerificationCodeModel.email == email_norm,
            EmailVerificationCodeModel.used.is_(False),
        )
        .order_by(EmailVerificationCodeModel.created_at.desc())
        .limit(1)
    )
    record = (await session.execute(stmt)).scalar_one_or_none()
    if record is None or record.code != cleaned_code:
        raise AuthenticationError(
            "El código de verificación es incorrecto. Revisá el correo o solicitá uno nuevo."
        )

    now = datetime.now(timezone.utc)
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if now > expires:
        raise AuthenticationError(
            "El código de verificación expiró. Solicitá uno nuevo."
        )

    record.used = True
    await session.flush()

    (
        access_token,
        expires_in,
        created_user,
    ) = await auth_service.create_verified_user_and_issue_token(
        email=email_norm,
        nombre_completo=record.nombre_completo,
        hashed_password=record.hashed_password,
    )
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        is_new_user=True,
        user=UserResponse.model_validate(created_user),
    )


def _validate_external_invite_active(invite: ExternalInviteModel | None) -> ExternalInviteModel:
    if invite is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No se encontró la invitación externa solicitada.",
        )
    if invite.revoked:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Esta invitación fue revocada por un administrador.",
        )
    if invite.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Esta invitación ya fue utilizada.",
        )
    expires = invite.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Esta invitación expiró. Pedile un nuevo enlace al administrador.",
        )
    return invite


@router.get(
    "/external-invite/{token}",
    response_model=ExternalInvitePublicInfo,
    summary="Validar token de invitación externa (público)",
)
async def get_external_invite_info(
    token: str,
    session: AsyncSession = Depends(get_db_session),
) -> ExternalInvitePublicInfo:
    invite = (
        await session.execute(
            select(ExternalInviteModel).where(ExternalInviteModel.token == token.strip())
        )
    ).scalar_one_or_none()
    invite = _validate_external_invite_active(invite)

    event = (
        await session.execute(select(EventModel).where(EventModel.id == invite.event_id))
    ).scalar_one_or_none()
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="El campamento asociado a esta invitación ya no existe.",
        )

    expires = invite.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)

    return ExternalInvitePublicInfo(
        valid=True,
        event_id=event.id,
        event_name=event.nombre,
        rol=RoleName(invite.role),
        email=invite.email,
        expires_at=expires,
    )


@router.post(
    "/external-invite/{token}/accept",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Aceptar invitación externa, crear usuario externo y obtener sesión JWT",
)
async def accept_external_invite(
    token: str,
    payload: ExternalInviteAcceptRequest,
    session: AsyncSession = Depends(get_db_session),
) -> TokenResponse:
    invite = (
        await session.execute(
            select(ExternalInviteModel).where(ExternalInviteModel.token == token.strip())
        )
    ).scalar_one_or_none()
    invite = _validate_external_invite_active(invite)

    email_norm = str(payload.email).strip().lower()
    if invite.email and invite.email.strip().lower() != email_norm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El correo ingresado no coincide con el correo de la invitación.",
        )

    existing_user = (
        await session.execute(
            select(UserModel).where(func.lower(UserModel.email) == email_norm)
        )
    ).scalar_one_or_none()
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una cuenta registrada con ese correo. Iniciá sesión con tu contraseña o cuenta de Google.",
        )

    base_username = re.sub(r"[^a-zA-Z0-9._-]", "", email_norm.split("@")[0])[:48] or "externo"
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
        await session.execute(select(RoleModel).where(RoleModel.nombre == invite.role))
    ).scalar_one_or_none()

    user_model = UserModel(
        username=candidate_username,
        email=email_norm,
        nombre_completo=payload.nombre_completo.strip()[:200],
        hashed_password=hash_password(payload.password),
        activo=True,
        is_external=True,
        roles=[role_row] if role_row is not None else [],
    )
    session.add(user_model)
    await session.flush()

    event_role = UserEventRoleModel(
        user_id=user_model.id,
        evento_id=invite.event_id,
        rol_evento_acceso=invite.role,
        es_creador=False,
        invitado_por_id=invite.created_by_user_id,
    )
    session.add(event_role)

    invite.used_at = datetime.now(timezone.utc)
    invite.used_by_user_id = user_model.id

    await session.commit()
    await session.refresh(user_model)

    user_entity = user_model_to_entity(user_model)
    role_names = [r.value for r in user_entity.role_names]
    access_token = create_access_token(
        subject=str(user_entity.id),
        username=user_entity.username,
        roles=role_names,
    )
    return TokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        is_new_user=True,
        user=UserResponse.model_validate(user_entity),
    )
