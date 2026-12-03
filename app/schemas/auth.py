from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.domain.enums import RoleName


class LoginRequest(BaseModel):
    """Credentials payload for JWT login."""

    username: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)


class RoleResponse(BaseModel):
    """Serialized representation of an RBAC Role."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    nombre: RoleName
    descripcion: Optional[str] = None


class UserCreate(BaseModel):
    """DTO for creating a system user with one or more RBAC roles."""

    username: str = Field(..., min_length=3, max_length=64)
    email: EmailStr
    nombre_completo: str = Field(..., min_length=2, max_length=200)
    password: str = Field(..., min_length=8, max_length=128)
    roles: List[RoleName] = Field(
        default_factory=lambda: [RoleName.PROFE],
        min_length=1,
    )
    activo: bool = True


class UserResponse(BaseModel):
    """Serialized representation of a system user."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: EmailStr
    nombre_completo: str
    activo: bool
    roles: List[RoleResponse] = Field(default_factory=list)
    created_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    """JWT access token response returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse
