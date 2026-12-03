import logging
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Header, status
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.api.dependencies import get_session_factory
from app.core.config import settings
from app.core.exceptions import AuthenticationError
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import SQLAlchemyEventRepository
from app.repositories.sqlalchemy.medical_repository import (
    SQLAlchemyMedicalRecordRepository,
)
from app.repositories.sqlalchemy.person_repository import SQLAlchemyPersonRepository
from app.schemas.medical import (
    GoogleFormsWebhookPayload,
    WebhookAcceptedResponse,
)
from app.services.medical_service import MedicalService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/webhooks", tags=["Webhooks e Integraciones"])


async def _process_google_forms_submission(
    payload: GoogleFormsWebhookPayload,
    session_factory: async_sessionmaker,
) -> None:
    """Background worker executing CU-01 upsert in its own ACID transaction."""
    async with session_factory() as session:
        try:
            service = MedicalService(
                medical_repository=SQLAlchemyMedicalRecordRepository(session),
                enrollment_repository=SQLAlchemyEnrollmentRepository(session),
                person_repository=SQLAlchemyPersonRepository(session),
                event_repository=SQLAlchemyEventRepository(session),
            )
            person, _, enrollment = await service.ingest_google_forms_webhook(
                payload
            )
            await session.commit()
            logger.info(
                "Webhook Google Forms procesado exitosamente: dni=%s, evento_id=%s, inscripcion_id=%s",
                person.dni,
                enrollment.evento_id,
                enrollment.id,
            )
        except Exception:
            await session.rollback()
            logger.exception(
                "Error procesando webhook Google Forms en segundo plano para dni=%s",
                payload.dni,
            )


@router.post(
    "/google-forms",
    response_model=WebhookAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Webhook asíncrono de ingesta desde Google Forms (RNF-2.2 / CU-01)",
)
async def receive_google_forms_webhook(
    payload: GoogleFormsWebhookPayload,
    background_tasks: BackgroundTasks,
    x_webhook_secret: Optional[str] = Header(
        default=None, alias="X-Webhook-Secret"
    ),
    session_factory: async_sessionmaker = Depends(get_session_factory),
) -> WebhookAcceptedResponse:
    if (
        settings.GOOGLE_FORMS_WEBHOOK_SECRET
        and x_webhook_secret != settings.GOOGLE_FORMS_WEBHOOK_SECRET
    ):
        raise AuthenticationError("Secreto de webhook inválido.")

    background_tasks.add_task(
        _process_google_forms_submission,
        payload,
        session_factory,
    )
    return WebhookAcceptedResponse(
        status="accepted",
        message=(
            "Respuesta de Google Forms recibida y encolada para procesamiento "
            "asíncrono (deduplicación por DNI y sincronización de ficha médica)."
        ),
        dni=payload.dni,
        evento_id=payload.evento_id,
    )
