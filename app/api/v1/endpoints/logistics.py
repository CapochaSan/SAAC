import io
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.dependencies import (
    assert_event_access_roles,
    get_current_user,
    get_event_service,
    get_financial_service,
    get_medical_service,
    get_subgroup_service,
    require_operational_reports,
    require_subgroup_logistics,
)
from app.core.database import get_db_session
from app.core.exceptions import DomainValidationError, EntityNotFoundError
from app.domain.enums import EstadoInscripcion
from app.models.logistics import (
    TransportLogisticsModel,
    TransportVehicleModel,
    TransportVehiclePassengerModel,
)
from app.repositories.sqlalchemy.models import EnrollmentModel, EventModel
from app.core.permissions import (
    FINANCIAL_ADMIN_ROLES,
    KITCHEN_REPORT_ROLES,
    OPERATIONAL_REPORTS_ROLES,
    assert_user_has_any_role,
)
from app.domain.entities import UserEntity
from app.domain.enums import ExportFormat, ReportType, TipoGrupo
from app.schemas.logistics import (
    InsuranceRosterResponse,
    TransportLogisticsResponse,
    TransportLogisticsUpdate,
    TransportParticipantResponse,
    TransportRosterResponse,
)
from app.schemas.subgroups import normalize_tipo_grupo
from app.services.event_service import EventService
from app.services.financial_service import FinancialService
from app.services.medical_service import MedicalService
from app.services.report_exporter import (
    export_financial_summary_report,
    export_insurance_roster,
    export_kitchen_summary,
    export_subgroups_report,
    export_transport_roster,
    export_vehicles_transport_roster,
)
from app.services.subgroup_service import SubgroupService

router = APIRouter(tags=["Logística de Transporte y Reportes"])


@router.get(
    "/events/{event_id}/transport",
    response_model=TransportRosterResponse,
    status_code=status.HTTP_200_OK,
    summary="Listado táctil de logística de colectivo (Ida/Vuelta y Check-in)",
)
async def get_event_transport_roster(
    event_id: int,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_operational_reports),
) -> TransportRosterResponse:
    participants = await subgroup_service.get_transport_roster(event_id)
    return TransportRosterResponse(
        evento_id=event_id,
        total_inscriptos=len(participants),
        total_viaja_ida=sum(1 for p in participants if p.viaja_ida),
        total_viaja_vuelta=sum(1 for p in participants if p.viaja_vuelta),
        total_check_in_ida=sum(1 for p in participants if p.check_in_ida),
        total_check_in_vuelta=sum(1 for p in participants if p.check_in_vuelta),
        participantes=[
            TransportParticipantResponse.model_validate(p)
            for p in participants
        ],
    )


@router.put(
    "/inscriptions/{inscription_id}/transport",
    response_model=TransportLogisticsResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar confirmación de transporte en colectivo (Ida/Vuelta y Check-in)",
)
async def update_inscription_transport(
    inscription_id: int,
    payload: TransportLogisticsUpdate,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TransportLogisticsResponse:
    updated = await subgroup_service.update_transport(inscription_id, payload)
    return TransportLogisticsResponse.model_validate(updated)


@router.get(
    "/events/{event_id}/reports/insurance",
    response_model=InsuranceRosterResponse,
    status_code=status.HTTP_200_OK,
    summary="Generar Planilla para el Seguro ordenada alfabéticamente (RF-5.2 / CU-04)",
)
async def get_insurance_roster(
    event_id: int,
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    _: UserEntity = Depends(require_operational_reports),
) -> InsuranceRosterResponse:
    roster = await subgroup_service.get_insurance_roster(event_id)
    return InsuranceRosterResponse.model_validate(roster)


@router.get(
    "/events/{event_id}/reports/export",
    status_code=status.HTTP_200_OK,
    summary="Exportar reportes operacionales del evento en PDF o Excel (.xlsx)",
)
async def export_event_report(
    event_id: int,
    format: str = Query(
        default="pdf",
        description="Formato de salida: 'pdf' o 'xlsx' (alias 'excel').",
    ),
    report_type: ReportType = Query(
        default=ReportType.INSURANCE,
        description="Tipo de reporte: 'insurance', 'transport', 'subgroups', 'kitchen' o 'financial'.",
    ),
    tipo_grupo: Optional[str] = Query(
        default=None,
        description="Requerido si report_type=subgroups (EQUIPO_COMPETICION, HABITACION, DEVOCIONAL, CUADRANTE_SERVICIO).",
    ),
    vehicle_ids: Optional[str] = Query(
        default=None,
        description="IDs de vehículos separados por coma para filtrar report_type=transport.",
    ),
    tramo: Optional[str] = Query(
        default=None,
        description="Tramo para report_type=transport: 'AMBOS', 'IDA' o 'VUELTA'.",
    ),
    subgroup_service: SubgroupService = Depends(get_subgroup_service),
    event_service: EventService = Depends(get_event_service),
    medical_service: MedicalService = Depends(get_medical_service),
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> StreamingResponse:
    # Enforce role-segregated export permissions (global OR event-level role)
    if report_type == ReportType.KITCHEN:
        await assert_event_access_roles(
            session,
            current_user,
            KITCHEN_REPORT_ROLES,
            event_id=event_id,
            resource_name="exportación de reporte de Cocina",
        )
    elif report_type == ReportType.FINANCIAL:
        await assert_event_access_roles(
            session,
            current_user,
            FINANCIAL_ADMIN_ROLES,
            event_id=event_id,
            resource_name="exportación de reporte Financiero",
        )
    else:
        await assert_event_access_roles(
            session,
            current_user,
            OPERATIONAL_REPORTS_ROLES,
            event_id=event_id,
            resource_name=f"exportación de reporte '{report_type.value}'",
        )

    fmt_clean = format.strip().lower()
    if fmt_clean == "excel":
        fmt_clean = "xlsx"
    try:
        export_fmt = ExportFormat(fmt_clean)
    except ValueError as exc:
        raise DomainValidationError(
            "Formato de exportación inválido. Use 'pdf' o 'xlsx'."
        ) from exc

    if report_type == ReportType.INSURANCE:
        roster = await subgroup_service.get_insurance_roster(event_id)
        filename, media_type, content = export_insurance_roster(
            roster, export_fmt
        )
    elif report_type == ReportType.TRANSPORT:
        event = await event_service.get_event_by_id(event_id)
        if vehicle_ids is not None or tramo is not None:
            parsed_ids: List[int] = []
            if vehicle_ids:
                for raw_id in vehicle_ids.split(","):
                    raw_id = raw_id.strip()
                    if raw_id.isdigit():
                        parsed_ids.append(int(raw_id))
            tramo_norm = (tramo or "AMBOS").strip().upper()
            if tramo_norm not in ("AMBOS", "IDA", "VUELTA"):
                tramo_norm = "AMBOS"

            v_stmt = (
                select(TransportVehicleModel)
                .where(TransportVehicleModel.evento_id == event_id)
                .order_by(TransportVehicleModel.id.asc())
            )
            if parsed_ids:
                v_stmt = v_stmt.where(TransportVehicleModel.id.in_(parsed_ids))
            vehicles = (await session.execute(v_stmt)).scalars().all()
            veh_ids = [v.id for v in vehicles]

            pax_by_veh: Dict[int, List[Tuple[TransportVehiclePassengerModel, EnrollmentModel]]] = {
                vid: [] for vid in veh_ids
            }
            if veh_ids:
                pax_rows = (
                    await session.execute(
                        select(TransportVehiclePassengerModel, EnrollmentModel)
                        .join(
                            EnrollmentModel,
                            EnrollmentModel.id
                            == TransportVehiclePassengerModel.inscripcion_id,
                        )
                        .options(selectinload(EnrollmentModel.persona))
                        .where(TransportVehiclePassengerModel.vehicle_id.in_(veh_ids))
                    )
                ).all()
                for assignment, enrollment in pax_rows:
                    pax_by_veh.setdefault(assignment.vehicle_id, []).append(
                        (assignment, enrollment)
                    )

            v_rows: List[Dict[str, Any]] = []
            for veh in vehicles:
                ordered_p = sorted(
                    pax_by_veh.get(veh.id, []),
                    key=lambda pair: (
                        pair[0].tramo,
                        pair[1].persona.nombre_completo
                        if pair[1] and pair[1].persona
                        else "",
                    ),
                )
                for p, enr in ordered_p:
                    if tramo_norm in ("IDA", "VUELTA") and p.tramo != tramo_norm:
                        continue
                    per = enr.persona if enr else None
                    if not per:
                        continue
                    tutor_str = " - ".join(
                        part
                        for part in (per.tutor_nombre, per.tutor_telefono)
                        if part
                    )
                    v_rows.append(
                        {
                            "vehiculo_nombre": f"{veh.nombre} ({veh.tipo})",
                            "nombre_completo": per.nombre_completo,
                            "dni": per.dni,
                            "rol_evento": enr.rol_evento if enr else "",
                            "tramo": p.tramo,
                            "subio": p.subio,
                            "tutor": tutor_str,
                        }
                    )

            single_label = (
                f"{vehicles[0].nombre} ({vehicles[0].tipo})"
                if len(vehicles) == 1
                else None
            )
            filename, media_type, content = export_vehicles_transport_roster(
                event_id,
                event.nombre,
                v_rows,
                single_label,
                tramo_norm,
                export_fmt,
            )
        else:
            participants = await subgroup_service.get_transport_roster(event_id)
            filename, media_type, content = export_transport_roster(
                event_id, event.nombre, participants, export_fmt
            )
    elif report_type == ReportType.KITCHEN:
        kitchen_summary = await medical_service.get_kitchen_summary(event_id)
        filename, media_type, content = export_kitchen_summary(
            kitchen_summary, export_fmt
        )
    elif report_type == ReportType.FINANCIAL:
        fin_summary = await financial_service.get_event_financial_summary(event_id)
        pending_items, _ = await financial_service.get_pending_balances(event_id)
        filename, media_type, content = export_financial_summary_report(
            fin_summary, pending_items, export_fmt
        )
    else:
        # report_type == ReportType.SUBGROUPS
        event = await event_service.get_event_by_id(event_id)
        resolved_type = (
            normalize_tipo_grupo(tipo_grupo)
            if tipo_grupo is not None
            else TipoGrupo.EQUIPO_COMPETICION
        )
        if not isinstance(resolved_type, TipoGrupo):
            allowed = ", ".join(t.value for t in TipoGrupo)
            raise DomainValidationError(
                f"tipo_grupo '{tipo_grupo}' inválido. Valores permitidos: {allowed}."
            )
        groups = await subgroup_service.list_subgroups_by_type(
            event_id, resolved_type
        )
        filename, media_type, content = export_subgroups_report(
            event_id, event.nombre, resolved_type, groups, export_fmt
        )

    return StreamingResponse(
        io.BytesIO(content),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


VALID_VEHICLE_TYPES = {"COLECTIVO", "TRAFIC", "COMBI", "AUTO", "OTRO"}
VALID_VEHICLE_TRAMOS = {"IDA", "VUELTA", "AMBOS"}
VALID_PASSENGER_TRAMOS = {"IDA", "VUELTA"}


class TransportVehicleCreate(BaseModel):
    nombre: str = Field(..., min_length=2, max_length=120)
    tipo: str = Field(default="COLECTIVO")
    capacidad_asientos: int = Field(..., ge=1, le=200)
    patente_opcional: Optional[str] = Field(default=None, max_length=30)
    responsable_nombre: Optional[str] = Field(default=None, max_length=120)
    responsable_telefono: Optional[str] = Field(default=None, max_length=50)
    observaciones: Optional[str] = Field(default=None, max_length=500)
    tramo: str = Field(default="AMBOS")


class TransportVehicleUpdate(BaseModel):
    nombre: Optional[str] = Field(default=None, min_length=2, max_length=120)
    tipo: Optional[str] = None
    capacidad_asientos: Optional[int] = Field(default=None, ge=1, le=200)
    patente_opcional: Optional[str] = Field(default=None, max_length=30)
    responsable_nombre: Optional[str] = Field(default=None, max_length=120)
    responsable_telefono: Optional[str] = Field(default=None, max_length=50)
    observaciones: Optional[str] = Field(default=None, max_length=500)
    tramo: Optional[str] = None


class TransportPassengerAssignRequest(BaseModel):
    inscripcion_id: int
    tramo: str = Field(default="IDA")
    mover: bool = False
    subio: bool = False


class TransportPassengerCheckInRequest(BaseModel):
    tramo: str = Field(default="IDA")
    subio: bool


class TransportVehiclePassengerResponse(BaseModel):
    id: int
    vehicle_id: int
    inscripcion_id: int
    tramo: str
    subio: bool
    nombre_completo: str
    dni: str
    rol_evento: str
    tutor_telefono: Optional[str] = None


class TransportVehicleResponse(BaseModel):
    id: int
    evento_id: int
    nombre: str
    tipo: str
    capacidad_asientos: int
    patente_opcional: Optional[str] = None
    responsable_nombre: Optional[str] = None
    responsable_telefono: Optional[str] = None
    observaciones: Optional[str] = None
    tramo: str
    ocupados_ida: int = 0
    ocupados_vuelta: int = 0
    pasajeros: List[TransportVehiclePassengerResponse] = Field(
        default_factory=list
    )


def _normalize_vehicle_type(raw: str) -> str:
    val = raw.strip().upper()
    if val not in VALID_VEHICLE_TYPES:
        raise DomainValidationError(
            f"Tipo de vehículo inválido '{raw}'. Permitidos: {', '.join(sorted(VALID_VEHICLE_TYPES))}."
        )
    return val


def _normalize_vehicle_tramo(raw: str) -> str:
    val = raw.strip().upper()
    if val not in VALID_VEHICLE_TRAMOS:
        raise DomainValidationError(
            f"Tramo inválido '{raw}'. Permitidos: IDA, VUELTA, AMBOS."
        )
    return val


def _normalize_passenger_tramo(raw: str) -> str:
    val = raw.strip().upper()
    if val not in VALID_PASSENGER_TRAMOS:
        raise DomainValidationError("El tramo del pasajero debe ser IDA o VUELTA.")
    return val


async def _serialize_vehicle(
    session: AsyncSession, vehicle: TransportVehicleModel
) -> TransportVehicleResponse:
    rows = (
        await session.execute(
            select(TransportVehiclePassengerModel, EnrollmentModel)
            .join(
                EnrollmentModel,
                EnrollmentModel.id == TransportVehiclePassengerModel.inscripcion_id,
            )
            .options(selectinload(EnrollmentModel.persona))
            .where(TransportVehiclePassengerModel.vehicle_id == vehicle.id)
        )
    ).all()

    pasajeros: List[TransportVehiclePassengerResponse] = []
    ocupados_ida = 0
    ocupados_vuelta = 0
    for assignment, enrollment in rows:
        if assignment.tramo == "IDA":
            ocupados_ida += 1
        elif assignment.tramo == "VUELTA":
            ocupados_vuelta += 1
        person = enrollment.persona
        pasajeros.append(
            TransportVehiclePassengerResponse(
                id=assignment.id,
                vehicle_id=vehicle.id,
                inscripcion_id=enrollment.id,
                tramo=assignment.tramo,
                subio=assignment.subio,
                nombre_completo=(
                    person.nombre_completo if person else f"Inscripción #{enrollment.id}"
                ),
                dni=person.dni if person else "",
                rol_evento=enrollment.rol_evento,
                tutor_telefono=person.tutor_telefono if person else None,
            )
        )

    return TransportVehicleResponse(
        id=vehicle.id,
        evento_id=vehicle.evento_id,
        nombre=vehicle.nombre,
        tipo=vehicle.tipo,
        capacidad_asientos=vehicle.capacidad_asientos,
        patente_opcional=vehicle.patente_opcional,
        responsable_nombre=vehicle.responsable_nombre,
        responsable_telefono=vehicle.responsable_telefono,
        observaciones=vehicle.observaciones,
        tramo=vehicle.tramo,
        ocupados_ida=ocupados_ida,
        ocupados_vuelta=ocupados_vuelta,
        pasajeros=sorted(pasajeros, key=lambda p: (p.tramo, p.nombre_completo)),
    )


@router.get(
    "/events/{event_id}/transports",
    response_model=List[TransportVehicleResponse],
    status_code=status.HTTP_200_OK,
    summary="Listar vehículos de transporte del campamento y sus pasajeros asignados",
)
async def list_transport_vehicles(
    event_id: int,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_operational_reports),
) -> List[TransportVehicleResponse]:
    vehicles = (
        await session.execute(
            select(TransportVehicleModel)
            .where(TransportVehicleModel.evento_id == event_id)
            .order_by(TransportVehicleModel.id.asc())
        )
    ).scalars().all()

    if not vehicles:
        # Bootstrap idempotente desde datos históricos (EnrollmentModel + TransportLogisticsModel)
        enrollments = (
            await session.execute(
                select(EnrollmentModel).where(
                    EnrollmentModel.evento_id == event_id,
                    EnrollmentModel.estado_inscripcion
                    != EstadoInscripcion.CANCELADA.value,
                )
            )
        ).scalars().all()

        logistics_rows = (
            await session.execute(
                select(TransportLogisticsModel).where(
                    TransportLogisticsModel.evento_id == event_id
                )
            )
        ).scalars().all()
        logistics_by_insc = {row.inscripcion_id: row for row in logistics_rows}

        ida_entries: List[Tuple[int, bool]] = []
        vuelta_entries: List[Tuple[int, bool]] = []

        for enr in enrollments:
            log = logistics_by_insc.get(enr.id)
            viaja_ida = bool(enr.va_colectivo_ida) or (
                bool(log.viaja_ida) if log is not None else False
            )
            viaja_vuelta = bool(enr.va_colectivo_vuelta) or (
                bool(log.viaja_vuelta) if log is not None else False
            )
            subio_ida = bool(log.check_in_ida) if log is not None else False
            subio_vuelta = bool(log.check_in_vuelta) if log is not None else False

            if viaja_ida:
                ida_entries.append((enr.id, subio_ida))
            if viaja_vuelta:
                vuelta_entries.append((enr.id, subio_vuelta))

        if ida_entries or vuelta_entries:
            capacidad = max(len(ida_entries), len(vuelta_entries), 45)
            vehicle = TransportVehicleModel(
                evento_id=event_id,
                nombre="Colectivo Principal",
                tipo="COLECTIVO",
                capacidad_asientos=capacidad,
                tramo="AMBOS",
            )
            session.add(vehicle)
            await session.flush()

            for insc_id, subio in ida_entries:
                session.add(
                    TransportVehiclePassengerModel(
                        vehicle_id=vehicle.id,
                        evento_id=event_id,
                        inscripcion_id=insc_id,
                        tramo="IDA",
                        subio=subio,
                    )
                )
            for insc_id, subio in vuelta_entries:
                session.add(
                    TransportVehiclePassengerModel(
                        vehicle_id=vehicle.id,
                        evento_id=event_id,
                        inscripcion_id=insc_id,
                        tramo="VUELTA",
                        subio=subio,
                    )
                )
            await session.commit()
            await session.refresh(vehicle)
            vehicles = [vehicle]

    return [await _serialize_vehicle(session, v) for v in vehicles]


@router.post(
    "/events/{event_id}/transports",
    response_model=TransportVehicleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un vehículo de transporte para el campamento",
)
async def create_transport_vehicle(
    event_id: int,
    payload: TransportVehicleCreate,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TransportVehicleResponse:
    event = (
        await session.execute(select(EventModel.id).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if event is None:
        raise EntityNotFoundError(f"No se encontró el evento con id={event_id}.")

    vehicle = TransportVehicleModel(
        evento_id=event_id,
        nombre=payload.nombre.strip(),
        tipo=_normalize_vehicle_type(payload.tipo),
        capacidad_asientos=payload.capacidad_asientos,
        patente_opcional=(
            payload.patente_opcional.strip() if payload.patente_opcional else None
        ),
        responsable_nombre=(
            payload.responsable_nombre.strip() if payload.responsable_nombre else None
        ),
        responsable_telefono=(
            payload.responsable_telefono.strip()
            if payload.responsable_telefono
            else None
        ),
        observaciones=(
            payload.observaciones.strip() if payload.observaciones else None
        ),
        tramo=_normalize_vehicle_tramo(payload.tramo),
    )
    session.add(vehicle)
    await session.commit()
    await session.refresh(vehicle)
    return await _serialize_vehicle(session, vehicle)


@router.patch(
    "/events/{event_id}/transports/{vehicle_id}",
    response_model=TransportVehicleResponse,
    status_code=status.HTTP_200_OK,
    summary="Editar datos de un vehículo de transporte",
)
async def update_transport_vehicle(
    event_id: int,
    vehicle_id: int,
    payload: TransportVehicleUpdate,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TransportVehicleResponse:
    vehicle = (
        await session.execute(
            select(TransportVehicleModel).where(
                TransportVehicleModel.id == vehicle_id,
                TransportVehicleModel.evento_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if vehicle is None:
        raise EntityNotFoundError(
            f"No se encontró el vehículo id={vehicle_id} en el evento {event_id}."
        )

    if payload.nombre is not None:
        vehicle.nombre = payload.nombre.strip()
    if payload.tipo is not None:
        vehicle.tipo = _normalize_vehicle_type(payload.tipo)
    if payload.tramo is not None:
        vehicle.tramo = _normalize_vehicle_tramo(payload.tramo)
    if payload.patente_opcional is not None:
        vehicle.patente_opcional = payload.patente_opcional.strip() or None
    if payload.responsable_nombre is not None:
        vehicle.responsable_nombre = payload.responsable_nombre.strip() or None
    if payload.responsable_telefono is not None:
        vehicle.responsable_telefono = (
            payload.responsable_telefono.strip() or None
        )
    if payload.observaciones is not None:
        vehicle.observaciones = payload.observaciones.strip() or None
    if payload.capacidad_asientos is not None:
        max_occ = 0
        for tr in ("IDA", "VUELTA"):
            cnt = (
                await session.execute(
                    select(func.count(TransportVehiclePassengerModel.id)).where(
                        TransportVehiclePassengerModel.vehicle_id == vehicle_id,
                        TransportVehiclePassengerModel.tramo == tr,
                    )
                )
            ).scalar_one()
            max_occ = max(max_occ, int(cnt))
        if payload.capacidad_asientos < max_occ:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"No podés reducir la capacidad por debajo de los {max_occ} pasajeros ya asignados.",
            )
        vehicle.capacidad_asientos = payload.capacidad_asientos

    await session.commit()
    await session.refresh(vehicle)
    return await _serialize_vehicle(session, vehicle)


@router.delete(
    "/events/{event_id}/transports/{vehicle_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar un vehículo de transporte",
)
async def delete_transport_vehicle(
    event_id: int,
    vehicle_id: int,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> Response:
    vehicle = (
        await session.execute(
            select(TransportVehicleModel).where(
                TransportVehicleModel.id == vehicle_id,
                TransportVehicleModel.evento_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if vehicle is None:
        raise EntityNotFoundError(
            f"No se encontró el vehículo id={vehicle_id} en el evento {event_id}."
        )
    await session.delete(vehicle)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/events/{event_id}/transports/{vehicle_id}/passengers",
    response_model=TransportVehicleResponse,
    status_code=status.HTTP_200_OK,
    summary="Asignar un pasajero a un vehículo en un tramo (IDA/VUELTA) con validación de capacidad y unicidad",
)
async def assign_transport_passenger(
    event_id: int,
    vehicle_id: int,
    payload: TransportPassengerAssignRequest,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TransportVehicleResponse:
    tramo = _normalize_passenger_tramo(payload.tramo)
    vehicle = (
        await session.execute(
            select(TransportVehicleModel).where(
                TransportVehicleModel.id == vehicle_id,
                TransportVehicleModel.evento_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if vehicle is None:
        raise EntityNotFoundError(
            f"No se encontró el vehículo id={vehicle_id} en el evento {event_id}."
        )

    if vehicle.tramo != "AMBOS" and vehicle.tramo != tramo:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"El vehículo '{vehicle.nombre}' solo está habilitado para el tramo {vehicle.tramo}.",
        )

    enrollment = (
        await session.execute(
            select(EnrollmentModel).where(
                EnrollmentModel.id == payload.inscripcion_id,
                EnrollmentModel.evento_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if enrollment is None:
        raise EntityNotFoundError(
            f"No se encontró la inscripción id={payload.inscripcion_id} en el evento {event_id}."
        )

    existing_assignment = (
        await session.execute(
            select(TransportVehiclePassengerModel).where(
                TransportVehiclePassengerModel.evento_id == event_id,
                TransportVehiclePassengerModel.inscripcion_id
                == payload.inscripcion_id,
                TransportVehiclePassengerModel.tramo == tramo,
            )
        )
    ).scalar_one_or_none()

    if existing_assignment is not None:
        if existing_assignment.vehicle_id == vehicle_id:
            existing_assignment.subio = payload.subio
            await session.commit()
            return await _serialize_vehicle(session, vehicle)

        other_vehicle = (
            await session.execute(
                select(TransportVehicleModel.nombre).where(
                    TransportVehicleModel.id == existing_assignment.vehicle_id
                )
            )
        ).scalar_one_or_none()
        if not payload.mover:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"El participante ya está asignado a '{other_vehicle or 'otro vehículo'}' "
                    f"en el tramo {tramo}. Confirmá moverlo para reasignarlo."
                ),
            )
        await session.delete(existing_assignment)
        await session.flush()

    current_count = (
        await session.execute(
            select(func.count(TransportVehiclePassengerModel.id)).where(
                TransportVehiclePassengerModel.vehicle_id == vehicle_id,
                TransportVehiclePassengerModel.tramo == tramo,
            )
        )
    ).scalar_one()

    if int(current_count) >= vehicle.capacidad_asientos:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"El vehículo '{vehicle.nombre}' alcanzó su capacidad máxima "
                f"({vehicle.capacidad_asientos} asientos) en {tramo}."
            ),
        )

    assignment = TransportVehiclePassengerModel(
        vehicle_id=vehicle_id,
        evento_id=event_id,
        inscripcion_id=payload.inscripcion_id,
        tramo=tramo,
        subio=payload.subio,
    )
    session.add(assignment)
    await session.commit()
    return await _serialize_vehicle(session, vehicle)


@router.patch(
    "/events/{event_id}/transports/{vehicle_id}/passengers/{inscripcion_id}",
    response_model=TransportVehicleResponse,
    status_code=status.HTTP_200_OK,
    summary="Marcar pase de lista (Subió / No subió) de un pasajero en un vehículo",
)
async def toggle_transport_passenger_checkin(
    event_id: int,
    vehicle_id: int,
    inscripcion_id: int,
    payload: TransportPassengerCheckInRequest,
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> TransportVehicleResponse:
    tramo = _normalize_passenger_tramo(payload.tramo)
    vehicle = (
        await session.execute(
            select(TransportVehicleModel).where(
                TransportVehicleModel.id == vehicle_id,
                TransportVehicleModel.evento_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if vehicle is None:
        raise EntityNotFoundError(
            f"No se encontró el vehículo id={vehicle_id} en el evento {event_id}."
        )

    assignment = (
        await session.execute(
            select(TransportVehiclePassengerModel).where(
                TransportVehiclePassengerModel.vehicle_id == vehicle_id,
                TransportVehiclePassengerModel.evento_id == event_id,
                TransportVehiclePassengerModel.inscripcion_id == inscripcion_id,
                TransportVehiclePassengerModel.tramo == tramo,
            )
        )
    ).scalar_one_or_none()
    if assignment is None:
        raise EntityNotFoundError(
            f"El pasajero no está asignado a este vehículo en el tramo {tramo}."
        )

    assignment.subio = payload.subio
    await session.commit()
    return await _serialize_vehicle(session, vehicle)


@router.delete(
    "/events/{event_id}/transports/{vehicle_id}/passengers/{inscripcion_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Quitar un pasajero de un vehículo en un tramo",
)
async def remove_transport_passenger(
    event_id: int,
    vehicle_id: int,
    inscripcion_id: int,
    tramo: str = Query(default="IDA"),
    session: AsyncSession = Depends(get_db_session),
    _: UserEntity = Depends(require_subgroup_logistics),
) -> Response:
    tramo_norm = _normalize_passenger_tramo(tramo)
    await session.execute(
        delete(TransportVehiclePassengerModel).where(
            TransportVehiclePassengerModel.vehicle_id == vehicle_id,
            TransportVehiclePassengerModel.evento_id == event_id,
            TransportVehiclePassengerModel.inscripcion_id == inscripcion_id,
            TransportVehiclePassengerModel.tramo == tramo_norm,
        )
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
