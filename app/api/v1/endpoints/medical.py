from fastapi import APIRouter, Depends, status

from app.api.dependencies import (
    get_medical_service,
    require_kitchen_access,
    require_medical_read,
    require_medical_write,
)
from app.domain.entities import UserEntity
from app.schemas.medical import (
    EventMedicalRecordItem,
    EventMedicalRecordsResponse,
    KitchenSummaryResponse,
    MedicalRecordResponse,
    MedicalRecordUpdate,
)
from app.services.medical_service import MedicalService

router = APIRouter(tags=["Fichas Médicas y Cocina"])


@router.get(
    "/events/{event_id}/medical-records",
    response_model=EventMedicalRecordsResponse,
    status_code=status.HTTP_200_OK,
    summary="Listado de fichas médicas del evento (Admin, Profe, Cocina, Médico)",
)
async def list_event_medical_records(
    event_id: int,
    medical_service: MedicalService = Depends(get_medical_service),
    _: UserEntity = Depends(require_medical_read),
) -> EventMedicalRecordsResponse:
    items = await medical_service.list_event_medical_records(event_id)
    return EventMedicalRecordsResponse(
        evento_id=event_id,
        total=len(items),
        items=[EventMedicalRecordItem.model_validate(item) for item in items],
    )


@router.get(
    "/events/{event_id}/kitchen-summary",
    response_model=KitchenSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Reporte consolidado de Cocina (menús especiales y alergias alimenticias)",
)
async def get_event_kitchen_summary(
    event_id: int,
    medical_service: MedicalService = Depends(get_medical_service),
    _: UserEntity = Depends(require_kitchen_access),
) -> KitchenSummaryResponse:
    summary = await medical_service.get_kitchen_summary(event_id)
    return KitchenSummaryResponse.model_validate(summary)


@router.put(
    "/inscriptions/{inscription_id}/medical-record",
    response_model=MedicalRecordResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualización o edición manual de ficha médica (Admin, Profe, Médico)",
)
async def update_inscription_medical_record(
    inscription_id: int,
    payload: MedicalRecordUpdate,
    medical_service: MedicalService = Depends(get_medical_service),
    _: UserEntity = Depends(require_medical_write),
) -> MedicalRecordResponse:
    updated = await medical_service.upsert_inscription_medical_record(
        inscription_id, payload
    )
    return MedicalRecordResponse.model_validate(updated)
