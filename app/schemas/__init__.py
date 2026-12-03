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
from app.schemas.financial import (
    AccountStatementResponse,
    EventFinancialSummaryResponse,
    FinancialMovementResponse,
    OfferingAssignCreate,
    OfferingAssignmentResponse,
    OfferingFundCreate,
    OfferingFundResponse,
    PaymentCreate,
    PaymentResponse,
    SalesCreditCreate,
    SalesCreditResponse,
    TariffOverrideRequest,
    TariffOverrideResponse,
)
from app.schemas.medical import (
    EventMedicalRecordItem,
    EventMedicalRecordsResponse,
    GoogleFormsWebhookPayload,
    KitchenParticipantItem,
    KitchenSummaryResponse,
    MedicalRecordResponse,
    MedicalRecordUpdate,
    WebhookAcceptedResponse,
)
from app.schemas.person import PersonCreate, PersonResponse

__all__ = [
    "AccountStatementResponse",
    "EnrollmentCreate",
    "EnrollmentListResponse",
    "EnrollmentResponse",
    "EventCreate",
    "EventFinancialSummaryResponse",
    "EventMedicalRecordItem",
    "EventMedicalRecordsResponse",
    "EventResponse",
    "FinancialMovementResponse",
    "GoogleFormsWebhookPayload",
    "KitchenParticipantItem",
    "KitchenSummaryResponse",
    "LoginRequest",
    "MedicalRecordResponse",
    "MedicalRecordUpdate",
    "OfferingAssignCreate",
    "OfferingAssignmentResponse",
    "OfferingFundCreate",
    "OfferingFundResponse",
    "PaymentCreate",
    "PaymentResponse",
    "PersonCreate",
    "PersonResponse",
    "RoleResponse",
    "SalesCreditCreate",
    "SalesCreditResponse",
    "TariffOverrideRequest",
    "TariffOverrideResponse",
    "TokenResponse",
    "UserCreate",
    "UserResponse",
    "WebhookAcceptedResponse",
]
