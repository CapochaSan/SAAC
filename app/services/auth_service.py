from __future__ import annotations

import re
import secrets
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import settings
from app.core.exceptions import (
    AuthenticationError,
    BusinessRuleViolationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.repositories.interfaces import (
    EventRepositoryInterface,
    UserRepositoryInterface,
)
from app.schemas.auth import UserCreate, UserUpdate


def _derive_username_from_email(email: str) -> str:
    local_part = email.split("@")[0].lower()
    cleaned = re.sub(r"[^a-z0-9._-]", "", local_part)
    return cleaned if len(cleaned) >= 3 else f"usr_{cleaned}"


async def verify_google_id_token(id_token: str) -> Dict[str, Any]:
    """Validate a Google OAuth 2.0 ID Token using Google's tokeninfo endpoint."""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": id_token},
            )
    except httpx.HTTPError as exc:
        raise AuthenticationError(
            "No se pudo conectar con Google para validar la sesión."
        ) from exc

    if response.status_code != 200:
        raise AuthenticationError("Token de Google inválido o expirado.")

    payload: Dict[str, Any] = response.json()
    email = str(payload.get("email") or "").strip().lower()
    email_verified = str(payload.get("email_verified", "")).lower() in {
        "true",
        "1",
    }
    if not email or not email_verified:
        raise AuthenticationError(
            "La cuenta de Google no tiene un correo electrónico verificado."
        )

    expected_aud = settings.GOOGLE_CLIENT_ID.strip()
    token_aud = str(payload.get("aud") or "").strip()
    if expected_aud and token_aud != expected_aud:
        raise AuthenticationError(
            "El token de Google no corresponde al Client ID configurado en SAAC."
        )

    return {
        "sub": str(payload.get("sub") or "").strip(),
        "email": email,
        "name": str(payload.get("name") or email.split("@")[0]).strip(),
        "picture": payload.get("picture"),
    }


class AuthService:
    """Use cases for authentication, Google OAuth 2.0, JWT issuance, and RBAC user management."""

    def __init__(
        self,
        user_repository: UserRepositoryInterface,
        event_repository: Optional[EventRepositoryInterface] = None,
    ) -> None:
        self._user_repo = user_repository
        self._event_repo = event_repository

    def _issue_jwt_for_user(self, user: UserEntity) -> Tuple[str, int]:
        access_token = create_access_token(
            subject=str(user.id),
            username=user.username,
            roles=[role.nombre.value for role in user.roles],
        )
        expires_in_seconds = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        return access_token, expires_in_seconds

    async def authenticate_and_issue_token(
        self, username: str, password: str
    ) -> Tuple[str, int, UserEntity]:
        """Validate credentials (accepting username or email) and generate a JWT."""
        identifier = username.strip()
        user = await self._user_repo.get_by_username(identifier)
        if user is None and "@" in identifier:
            user = await self._user_repo.get_by_email(identifier.lower())

        if user is None or not verify_password(password, user.hashed_password):
            raise AuthenticationError("Credenciales inválidas.")

        if not user.activo:
            raise AuthenticationError("La cuenta de usuario se encuentra inactiva.")

        access_token, expires_in = self._issue_jwt_for_user(user)
        return access_token, expires_in, user

    async def authenticate_with_google(
        self, id_token: str
    ) -> Tuple[str, int, UserEntity, bool]:
        """Validate a Google ID Token, auto-register if needed, claim invitations, and issue JWT."""
        profile = await verify_google_id_token(id_token)
        google_sub = profile["sub"]
        email = profile["email"]
        full_name = profile["name"]
        avatar_url = profile.get("picture")

        user: Optional[UserEntity] = None
        if google_sub:
            user = await self._user_repo.get_by_google_sub(google_sub)
        if user is None:
            user = await self._user_repo.get_by_email(email)

        is_new_user = False
        if user is not None:
            if not user.activo:
                raise AuthenticationError(
                    "La cuenta de usuario se encuentra inactiva."
                )
            assert user.id is not None
            user = await self._user_repo.update_google_profile(
                user.id,
                nombre_completo=full_name,
                avatar_url=avatar_url,
                google_sub=google_sub or None,
            )
        else:
            is_new_user = True
            base = _derive_username_from_email(email)
            username = base
            suffix = 1
            while await self._user_repo.get_by_username(username) is not None:
                suffix += 1
                username = f"{base}{suffix}"

            await self._user_repo.ensure_default_roles()
            default_roles = await self._user_repo.get_roles_by_names(
                [RoleName.PROFE]
            )
            random_secret = secrets.token_urlsafe(32)
            new_entity = UserEntity(
                username=username,
                email=email,
                nombre_completo=full_name,
                hashed_password=hash_password(random_secret),
                activo=True,
                avatar_url=avatar_url,
                google_sub=google_sub or None,
                roles=default_roles,
            )
            user = await self._user_repo.create(new_entity)

        if self._event_repo is not None and user.id is not None:
            await self._event_repo.claim_pending_invitations_for_user(
                user.id, user.email
            )

        access_token, expires_in = self._issue_jwt_for_user(user)
        return access_token, expires_in, user, is_new_user

    async def authenticate_with_sami_sso(
        self, ticket: str
    ) -> Tuple[str, int, UserEntity, bool]:
        """Validate a one-time SAMI SSO ticket, find/create user by email, and issue SAAC JWT."""
        sami_url = settings.SAMI_API_URL.strip().rstrip("/")
        api_key = settings.ECOSISTEMA_API_KEY.strip()
        if not sami_url or not api_key:
            raise AuthenticationError(
                "Integración SSO con SAMI no configurada en el servidor."
            )

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    f"{sami_url}/api/v1/integracion/saac/sso-validate",
                    json={"ticket": ticket.strip()},
                    headers={"X-Ecosistema-Key": api_key},
                )
        except httpx.RequestError as exc:
            raise AuthenticationError(
                "No se pudo validar el ticket SSO con SAMI."
            ) from exc

        if resp.status_code not in (200, 201):
            raise AuthenticationError("Ticket SSO inválido o expirado.")

        data = resp.json()
        if not data.get("valid") or not data.get("email"):
            raise AuthenticationError("Ticket SSO inválido o expirado.")

        email = str(data["email"]).strip().lower()
        full_name = str(data.get("nombre") or email.split("@")[0]).strip()[:200]
        sami_rol = str(data.get("rol") or "").strip().upper()
        avatar_url = str(data.get("avatarUrl") or "").strip() or None

        user = await self._user_repo.get_by_email(email)
        is_new_user = False
        if user is not None:
            if not user.activo:
                raise AuthenticationError(
                    "La cuenta de usuario se encuentra inactiva."
                )
            if avatar_url and user.avatar_url != avatar_url and user.id is not None:
                user = await self._user_repo.update_google_profile(
                    user.id,
                    nombre_completo=user.nombre_completo,
                    avatar_url=avatar_url,
                    google_sub=user.google_sub,
                )
        else:
            is_new_user = True
            base = _derive_username_from_email(email)
            username = base
            suffix = 1
            while await self._user_repo.get_by_username(username) is not None:
                suffix += 1
                username = f"{base}{suffix}"

            await self._user_repo.ensure_default_roles()
            target_role = (
                RoleName.ADMIN if sami_rol == "ADMIN_PASTOR" else RoleName.PROFE
            )
            default_roles = await self._user_repo.get_roles_by_names([target_role])
            random_secret = secrets.token_urlsafe(32)
            new_entity = UserEntity(
                username=username,
                email=email,
                nombre_completo=full_name,
                hashed_password=hash_password(random_secret),
                activo=True,
                avatar_url=avatar_url,
                roles=default_roles,
            )
            user = await self._user_repo.create(new_entity)

        if self._event_repo is not None and user.id is not None:
            await self._event_repo.claim_pending_invitations_for_user(
                user.id, user.email
            )

        access_token, expires_in = self._issue_jwt_for_user(user)
        return access_token, expires_in, user, is_new_user

    async def create_verified_user_and_issue_token(
        self,
        *,
        email: str,
        nombre_completo: str,
        hashed_password: str,
    ) -> Tuple[str, int, UserEntity]:
        """Create a newly email-verified user, claim pending camp invitations, and issue JWT."""
        normalized_email = email.strip().lower()
        if await self._user_repo.get_by_email(normalized_email) is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un usuario con el email '{normalized_email}'."
            )

        base = _derive_username_from_email(normalized_email)
        username = base
        suffix = 1
        while await self._user_repo.get_by_username(username) is not None:
            suffix += 1
            username = f"{base}{suffix}"

        await self._user_repo.ensure_default_roles()
        default_roles = await self._user_repo.get_roles_by_names(
            [RoleName.PROFE]
        )
        new_entity = UserEntity(
            username=username,
            email=normalized_email,
            nombre_completo=nombre_completo.strip(),
            hashed_password=hashed_password,
            activo=True,
            roles=default_roles,
        )
        created = await self._user_repo.create(new_entity)
        if self._event_repo is not None and created.id is not None:
            await self._event_repo.claim_pending_invitations_for_user(
                created.id, created.email
            )
        access_token, expires_in = self._issue_jwt_for_user(created)
        return access_token, expires_in, created

    async def get_active_user_by_id(self, user_id: int) -> UserEntity:
        """Fetch an active user by primary key for JWT request authentication."""
        user = await self._user_repo.get_by_id(user_id)
        if user is None:
            raise AuthenticationError("Usuario no encontrado.")
        if not user.activo:
            raise AuthenticationError("La cuenta de usuario se encuentra inactiva.")
        return user

    async def register_user(self, data: UserCreate) -> UserEntity:
        """Create a new user with one or more RBAC roles and claim pending camp invitations."""
        email = str(data.email).lower()
        if await self._user_repo.get_by_email(email) is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un usuario con el email '{email}'."
            )

        if data.username:
            username = data.username.strip()
            if await self._user_repo.get_by_username(username) is not None:
                raise EntityAlreadyExistsError(
                    f"Ya existe un usuario con el username '{username}'."
                )
        else:
            base = _derive_username_from_email(email)
            username = base
            suffix = 1
            while await self._user_repo.get_by_username(username) is not None:
                suffix += 1
                username = f"{base}{suffix}"

        await self._user_repo.ensure_default_roles()
        unique_role_names = list(dict.fromkeys(data.roles))
        roles = await self._user_repo.get_roles_by_names(unique_role_names)
        if len(roles) != len(unique_role_names):
            raise EntityNotFoundError(
                "Uno o más roles solicitados no existen en el sistema."
            )

        entity = UserEntity(
            username=username,
            email=email,
            nombre_completo=data.nombre_completo.strip(),
            hashed_password=hash_password(data.password),
            activo=data.activo,
            roles=roles,
        )
        created = await self._user_repo.create(entity)
        if self._event_repo is not None and created.id is not None:
            await self._event_repo.claim_pending_invitations_for_user(
                created.id, created.email
            )
        return created

    async def list_users(
        self,
        *,
        role: Optional[RoleName] = None,
        activo: Optional[bool] = None,
        search: Optional[str] = None,
    ) -> List[UserEntity]:
        return await self._user_repo.list_users(
            role=role,
            activo=activo,
            search=search,
        )

    async def update_user(
        self,
        user_id: int,
        data: UserUpdate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> UserEntity:
        existing = await self._user_repo.get_by_id(user_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        # Prevent administrator self-lockout
        if actor_user_id is not None and actor_user_id == user_id:
            if data.activo is False:
                raise BusinessRuleViolationError(
                    "No podés desactivar tu propia cuenta de Administrador."
                )
            if data.roles is not None and RoleName.ADMIN not in data.roles:
                raise BusinessRuleViolationError(
                    "No podés quitarte el rol Admin a vos mismo."
                )

        normalized_email: Optional[str] = None
        if data.email is not None:
            normalized_email = str(data.email).lower()
            other = await self._user_repo.get_by_email(normalized_email)
            if other is not None and other.id != user_id:
                raise EntityAlreadyExistsError(
                    f"El email '{normalized_email}' ya está en uso por otro usuario."
                )

        unique_roles: Optional[List[RoleName]] = None
        if data.roles is not None:
            await self._user_repo.ensure_default_roles()
            unique_roles = list(dict.fromkeys(data.roles))
            found_roles = await self._user_repo.get_roles_by_names(unique_roles)
            if len(found_roles) != len(unique_roles):
                raise EntityNotFoundError(
                    "Uno o más roles solicitados no existen en el sistema."
                )

        return await self._user_repo.update_user(
            user_id,
            nombre_completo=(
                data.nombre_completo.strip()
                if data.nombre_completo is not None
                else None
            ),
            email=normalized_email,
            activo=data.activo,
            role_names=unique_roles,
        )

    async def delete_user(
        self,
        user_id: int,
        *,
        actor_user_id: Optional[int] = None,
    ) -> None:
        if actor_user_id is not None and actor_user_id == user_id:
            raise BusinessRuleViolationError(
                "No podés eliminar tu propia cuenta."
            )

        existing = await self._user_repo.get_by_id(user_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )

        if existing.activo and existing.has_role(RoleName.ADMIN):
            active_admins = await self._user_repo.list_users(
                role=RoleName.ADMIN, activo=True
            )
            if len(active_admins) <= 1:
                raise BusinessRuleViolationError(
                    "Debe quedar al menos un administrador activo."
                )

        await self._user_repo.delete_user(user_id)

    async def reset_user_password(
        self, user_id: int, new_password: str
    ) -> UserEntity:
        existing = await self._user_repo.get_by_id(user_id)
        if existing is None:
            raise EntityNotFoundError(
                f"No se encontró el usuario con id={user_id}."
            )
        return await self._user_repo.update_password(
            user_id, hash_password(new_password)
        )
