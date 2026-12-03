"""Pydantic v2 DTO schemas for request validation and response serialization."""

from app.schemas.auth import (
    LoginRequest,
    RoleResponse,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.schemas.enrollment import (
    EnrollmentCreate,
    EnrollmentListResponse,
    EnrollmentResponse,
)
from app.schemas.event import EventCreate, EventResponse
from app.schemas.person import PersonCreate, PersonResponse

__all__ = [
    "EnrollmentCreate",
    "EnrollmentListResponse",
    "EnrollmentResponse",
    "EventCreate",
    "EventResponse",
    "LoginRequest",
    "PersonCreate",
    "PersonResponse",
    "RoleResponse",
    "TokenResponse",
    "UserCreate",
    "UserResponse",
]
