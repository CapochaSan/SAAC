import json
from typing import List, Optional

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_medical_service,
    require_kitchen_access,
    require_medical_read,
    require_medical_write,
)
from app.core.database import get_db_session
from app.domain.entities import UserEntity
from app.models.medical import EventEmergencyInfoModel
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


class EmergencyContactItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    nombre: str = Field(..., min_length=1, max_length=120)
    rol: str = Field(default="", max_length=80)
    telefono: str = Field(..., min_length=1, max_length=50)
    observaciones: Optional[str] = Field(default=None, max_length=255)


class EmergencyHospitalItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    nombre: str = Field(..., min_length=1, max_length=150)
    direccion: str = Field(default="", max_length=255)
    telefono: Optional[str] = Field(default=None, max_length=50)
    observaciones: Optional[str] = Field(default=None, max_length=255)
    maps_url: Optional[str] = Field(default=None, max_length=500)


class EventEmergencyInfoPayload(BaseModel):
    contactos: List[EmergencyContactItem] = Field(default_factory=list, max_length=50)
    hospitales: List[EmergencyHospitalItem] = Field(default_factory=list, max_length=50)


@router.get(
    "/events/{event_id}/emergency-info",
    response_model=EventEmergencyInfoPayload,
    summary="Obtener contactos de emergencia y hospitales cercanos del campamento",
)
async def get_event_emergency_info(
    event_id: int,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_medical_read),
) -> EventEmergencyInfoPayload:
    row = (
        await session.execute(
            select(EventEmergencyInfoModel).where(
                EventEmergencyInfoModel.evento_id == event_id
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return EventEmergencyInfoPayload()
    try:
        contactos = json.loads(row.contactos_json or "[]")
    except Exception:
        contactos = []
    try:
        hospitales = json.loads(row.hospitales_json or "[]")
    except Exception:
        hospitales = []
    return EventEmergencyInfoPayload(contactos=contactos, hospitales=hospitales)


@router.put(
    "/events/{event_id}/emergency-info",
    response_model=EventEmergencyInfoPayload,
    summary="Guardar contactos de emergencia y hospitales cercanos del campamento",
)
async def upsert_event_emergency_info(
    event_id: int,
    payload: EventEmergencyInfoPayload,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_medical_write),
) -> EventEmergencyInfoPayload:
    row = (
        await session.execute(
            select(EventEmergencyInfoModel).where(
                EventEmergencyInfoModel.evento_id == event_id
            )
        )
    ).scalar_one_or_none()
    c_json = json.dumps([c.model_dump() for c in payload.contactos])
    h_json = json.dumps([h.model_dump() for h in payload.hospitales])
    if row is None:
        row = EventEmergencyInfoModel(
            evento_id=event_id,
            contactos_json=c_json,
            hospitales_json=h_json,
        )
        session.add(row)
    else:
        row.contactos_json = c_json
        row.hospitales_json = h_json
    await session.commit()
    return payload
