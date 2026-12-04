from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    assert_event_access_roles,
    get_current_user,
    get_enrollment_service,
)
from app.core.database import get_db_session
from app.domain.entities import UserEntity
from app.domain.enums import EstadoPago, RolEvento, RoleName
from app.schemas.enrollment import (
    EnrollmentAttendanceUpdate,
    EnrollmentCreate,
    EnrollmentListResponse,
    EnrollmentResponse,
    EnrollmentUpdate,
)
from app.services.enrollment_service import EnrollmentService

router = APIRouter(prefix="/enrollments", tags=["Inscripciones"])


@router.post(
    "/",
    response_model=EnrollmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar inscripción en un evento (Admin, Tesorero o Profe)",
)
async def create_enrollment(
    payload: EnrollmentCreate,
    enrollment_service: EnrollmentService = Depends(get_enrollment_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EnrollmentResponse:
    await assert_event_access_roles(
        session,
        current_user,
        (RoleName.ADMIN, RoleName.TESORERO, RoleName.PROFE),
        event_id=payload.evento_id,
        resource_name="inscripciones del campamento",
    )
    created = await enrollment_service.create_enrollment(
        payload, actor_user_id=current_user.id
    )
    return EnrollmentResponse.model_validate(created)


@router.get(
    "/event/{event_id}",
    response_model=EnrollmentListResponse,
    summary="Listar inscripciones de un evento con filtros operativos",
)
async def list_event_enrollments(
    event_id: int,
    rol_evento: Optional[RolEvento] = Query(
        default=None,
        description="Filtrar por rol dentro del evento.",
    ),
    estado_pago: Optional[EstadoPago] = Query(
        default=None,
        description="Filtrar por estado de pago.",
    ),
    va_colectivo_ida: Optional[bool] = Query(
        default=None,
        description="Filtrar por traslado en colectivo de ida.",
    ),
    va_colectivo_vuelta: Optional[bool] = Query(
        default=None,
        description="Filtrar por traslado en colectivo de vuelta.",
    ),
    con_restriccion_alimentaria: Optional[bool] = Query(
        default=None,
        description="Filtrar inscriptos con o sin restricción alimentaria (útil para Cocina).",
    ),
    con_alergias: Optional[bool] = Query(
        default=None,
        description="Filtrar inscriptos con o sin alergias/condiciones médicas.",
    ),
    search: Optional[str] = Query(
        default=None,
        min_length=1,
        max_length=100,
        description="Buscar por nombre completo o DNI de la persona.",
    ),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    enrollment_service: EnrollmentService = Depends(get_enrollment_service),
    _: UserEntity = Depends(get_current_user),
) -> EnrollmentListResponse:
    items, total = await enrollment_service.list_enrollments_by_event(
        event_id,
        rol_evento=rol_evento,
        estado_pago=estado_pago,
        va_colectivo_ida=va_colectivo_ida,
        va_colectivo_vuelta=va_colectivo_vuelta,
        con_restriccion_alimentaria=con_restriccion_alimentaria,
        con_alergias=con_alergias,
        search=search,
        skip=skip,
        limit=limit,
    )
    return EnrollmentListResponse(
        evento_id=event_id,
        total=total,
        items=[EnrollmentResponse.model_validate(item) for item in items],
    )


@router.put(
    "/{enrollment_id}",
    response_model=EnrollmentResponse,
    summary="Modificar datos personales e inscripción de un campamentista",
)
async def update_enrollment(
    enrollment_id: int,
    payload: EnrollmentUpdate,
    enrollment_service: EnrollmentService = Depends(get_enrollment_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EnrollmentResponse:
    await assert_event_access_roles(
        session,
        current_user,
        (RoleName.ADMIN, RoleName.TESORERO, RoleName.PROFE),
        inscription_id=enrollment_id,
        resource_name="edición de campamentistas",
    )
    updated = await enrollment_service.update_enrollment(enrollment_id, payload)
    return EnrollmentResponse.model_validate(updated)


@router.patch(
    "/{enrollment_id}/attendance",
    response_model=EnrollmentResponse,
    summary="Marcar un campamentista como 'No asiste' o reactivarlo",
)
async def toggle_enrollment_attendance(
    enrollment_id: int,
    payload: EnrollmentAttendanceUpdate,
    enrollment_service: EnrollmentService = Depends(get_enrollment_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EnrollmentResponse:
    await assert_event_access_roles(
        session,
        current_user,
        (RoleName.ADMIN, RoleName.TESORERO, RoleName.PROFE),
        inscription_id=enrollment_id,
        resource_name="asistencia de campamentistas",
    )
    updated = await enrollment_service.set_attendance(
        enrollment_id, asiste=payload.asiste
    )
    return EnrollmentResponse.model_validate(updated)


@router.delete(
    "/{enrollment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar a un campamentista de este evento",
)
async def delete_enrollment(
    enrollment_id: int,
    enrollment_service: EnrollmentService = Depends(get_enrollment_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await assert_event_access_roles(
        session,
        current_user,
        (RoleName.ADMIN, RoleName.TESORERO, RoleName.PROFE),
        inscription_id=enrollment_id,
        resource_name="eliminación de campamentistas",
    )
    await enrollment_service.delete_enrollment(enrollment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
