import io
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.core.exceptions import DomainValidationError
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
