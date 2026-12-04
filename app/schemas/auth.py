from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.domain.enums import RoleName


class LoginRequest(BaseModel):
    """Credentials payload for JWT login."""

    username: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)


class GoogleLoginRequest(BaseModel):
    """Google Identity Services ID Token payload for OAuth 2.0 login."""

    id_token: str = Field(..., min_length=20)


class RoleResponse(BaseModel):
    """Serialized representation of an RBAC Role."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    nombre: RoleName
    descripcion: Optional[str] = None


class UserCreate(BaseModel):
    """DTO for creating a system user with one or more RBAC roles."""

    username: Optional[str] = Field(default=None, min_length=3, max_length=64)
    email: EmailStr
    nombre_completo: str = Field(..., min_length=2, max_length=200)
    password: str = Field(..., min_length=8, max_length=128)
    roles: List[RoleName] = Field(
        default_factory=lambda: [RoleName.PROFE],
        min_length=1,
    )
    activo: bool = True


class UserUpdate(BaseModel):
    """DTO for editing user details, assigned RBAC roles, or active status."""

    nombre_completo: Optional[str] = Field(default=None, min_length=2, max_length=200)
    email: Optional[EmailStr] = None
    roles: Optional[List[RoleName]] = Field(default=None, min_length=1)
    activo: Optional[bool] = None


class PasswordResetRequest(BaseModel):
    """DTO for administrator password reset."""

    new_password: str = Field(..., min_length=8, max_length=128)


class UserResponse(BaseModel):
    """Serialized representation of a system user."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: EmailStr
    nombre_completo: str
    activo: bool
    avatar_url: Optional[str] = None
    roles: List[RoleResponse] = Field(default_factory=list)
    created_at: Optional[datetime] = None


class UserListResponse(BaseModel):
    """Filtered list of system users."""

    total: int
    items: List[UserResponse] = Field(default_factory=list)


class TokenResponse(BaseModel):
    """JWT access token response returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    is_new_user: bool = False
    user: UserResponse
