from __future__ import annotations

import json
from datetime import date
from io import BytesIO
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user, get_event_service
from app.core.database import get_db_session
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.models.schedule import ActivityCategoryModel, ScheduleActivityModel
from app.repositories.sqlalchemy.models import EventModel
from app.schemas.schedule import (
    ActivityCategoryCreate,
    ActivityCategoryResponse,
    ActivityCategoryUpdate,
    EventScheduleResponse,
    ScheduleActivityCreate,
    ScheduleActivityResponse,
    ScheduleActivityUpdate,
    ScheduleSettingsUpdate,
)
from app.services.event_service import EventService

router = APIRouter(
    prefix="/events/{event_id}/schedule",
    tags=["Cronograma de Actividades"],
)

DEFAULT_CATEGORIES = [
    {"nombre": "Reunión General", "color": "#1F5E4B", "icono": "Users", "orden": 1},
    {"nombre": "Devocional", "color": "#2D6A4F", "icono": "BookOpen", "orden": 2},
    {"nombre": "Juego", "color": "#C85A32", "icono": "Gamepad2", "orden": 3},
    {"nombre": "Actividad Deportiva", "color": "#2B6CB0", "icono": "Trophy", "orden": 4},
    {"nombre": "Comida", "color": "#9C6644", "icono": "Utensils", "orden": 5},
    {"nombre": "Tiempo Libre", "color": "#64748B", "icono": "Coffee", "orden": 6},
]

_MANAGER_ROLES = {RoleName.ADMIN, RoleName.PROFE}


async def _assert_can_edit_schedule(
    event_id: int,
    current_user: UserEntity,
    event_service: EventService,
) -> EventModel:
    event = await event_service.get_event_for_user(event_id, current_user)
    if current_user.has_role(RoleName.ADMIN):
        return event
    mi_rol = getattr(event, "mi_rol", None)
    if mi_rol in _MANAGER_ROLES or current_user.has_role(RoleName.PROFE):
        return event
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Solo Administradores o Profes pueden editar el cronograma.",
    )


async def _get_event_orm(session: AsyncSession, event_id: int) -> EventModel:
    ev = (
        await session.execute(select(EventModel).where(EventModel.id == event_id))
    ).scalar_one_or_none()
    if ev is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campamento no encontrado.",
        )
    return ev


async def _ensure_default_categories(
    session: AsyncSession, event_id: int
) -> List[ActivityCategoryModel]:
    existing = (
        await session.execute(
            select(ActivityCategoryModel)
            .where(ActivityCategoryModel.event_id == event_id)
            .order_by(ActivityCategoryModel.orden.asc(), ActivityCategoryModel.id.asc())
        )
    ).scalars().all()
    if existing:
        return list(existing)

    created: List[ActivityCategoryModel] = []
    for item in DEFAULT_CATEGORIES:
        cat = ActivityCategoryModel(
            event_id=event_id,
            nombre=item["nombre"],
            color=item["color"],
            icono=item["icono"],
            orden=item["orden"],
        )
        session.add(cat)
        created.append(cat)
    await session.flush()
    await session.commit()
    return (
        await session.execute(
            select(ActivityCategoryModel)
            .where(ActivityCategoryModel.event_id == event_id)
            .order_by(ActivityCategoryModel.orden.asc(), ActivityCategoryModel.id.asc())
        )
    ).scalars().all()


def _parse_hitos(raw: Optional[str]) -> Dict[str, List[str]]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return {}
        out: Dict[str, List[str]] = {}
        for k, v in parsed.items():
            if isinstance(v, list):
                out[str(k)] = [str(x).strip() for x in v if str(x).strip()][:4]
        return out
    except Exception:
        return {}


def _assert_date_in_camp_range(event_orm: EventModel, fecha_val: date) -> None:
    if fecha_val < event_orm.fecha_inicio or fecha_val > event_orm.fecha_fin:
        start_txt = event_orm.fecha_inicio.strftime("%d/%m")
        end_txt = event_orm.fecha_fin.strftime("%d/%m")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "La fecha de la actividad debe estar dentro de los días del "
                f"campamento ({start_txt} al {end_txt})."
            ),
        )


async def _check_overlap(
    session: AsyncSession,
    event_orm: EventModel,
    fecha_val: date,
    hora_inicio: str,
    hora_fin: str,
    exclude_id: Optional[int] = None,
) -> None:
    if bool(getattr(event_orm, "permitir_solapamiento_cronograma", True)):
        return
    conds = [
        ScheduleActivityModel.event_id == event_orm.id,
        ScheduleActivityModel.fecha == fecha_val,
        ScheduleActivityModel.hora_inicio < hora_fin,
        ScheduleActivityModel.hora_fin > hora_inicio,
    ]
    if exclude_id is not None:
        conds.append(ScheduleActivityModel.id != exclude_id)
    conflict = (
        await session.execute(
            select(ScheduleActivityModel)
            .where(and_(*conds))
            .order_by(ScheduleActivityModel.hora_inicio.asc())
        )
    ).scalars().first()
    if conflict is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f'El horario se superpone con "{conflict.titulo}" '
                f"({conflict.hora_inicio}–{conflict.hora_fin}). "
                "Activá 'Permitir actividades en paralelo' o ajustá el horario."
            ),
        )


@router.get("/categories", response_model=List[ActivityCategoryResponse])
async def list_categories(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> List[ActivityCategoryResponse]:
    await event_service.get_event_for_user(event_id, current_user)
    cats = await _ensure_default_categories(session, event_id)
    return [ActivityCategoryResponse.model_validate(c) for c in cats]


@router.post(
    "/categories",
    response_model=ActivityCategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_category(
    event_id: int,
    payload: ActivityCategoryCreate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ActivityCategoryResponse:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    cat = ActivityCategoryModel(
        event_id=event_id,
        nombre=payload.nombre.strip(),
        color=payload.color,
        icono=payload.icono.strip(),
        orden=payload.orden,
    )
    session.add(cat)
    await session.commit()
    await session.refresh(cat)
    return ActivityCategoryResponse.model_validate(cat)


@router.patch("/categories/{category_id}", response_model=ActivityCategoryResponse)
async def update_category(
    event_id: int,
    category_id: int,
    payload: ActivityCategoryUpdate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ActivityCategoryResponse:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    cat = (
        await session.execute(
            select(ActivityCategoryModel).where(
                ActivityCategoryModel.id == category_id,
                ActivityCategoryModel.event_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if cat is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada.")
    if payload.nombre is not None:
        cat.nombre = payload.nombre.strip()
    if payload.color is not None:
        cat.color = payload.color
    if payload.icono is not None:
        cat.icono = payload.icono.strip()
    if payload.orden is not None:
        cat.orden = payload.orden
    await session.commit()
    await session.refresh(cat)
    return ActivityCategoryResponse.model_validate(cat)


@router.delete(
    "/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_category(
    event_id: int,
    category_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    cat = (
        await session.execute(
            select(ActivityCategoryModel).where(
                ActivityCategoryModel.id == category_id,
                ActivityCategoryModel.event_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if cat is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada.")
    await session.delete(cat)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/activities", response_model=EventScheduleResponse)
async def list_activities(
    event_id: int,
    fecha: Optional[date] = Query(default=None),
    categoria_id: Optional[int] = Query(default=None),
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EventScheduleResponse:
    await event_service.get_event_for_user(event_id, current_user)
    event_orm = await _get_event_orm(session, event_id)
    cats = await _ensure_default_categories(session, event_id)

    conds = [ScheduleActivityModel.event_id == event_id]
    if fecha is not None:
        conds.append(ScheduleActivityModel.fecha == fecha)
    if categoria_id is not None:
        conds.append(ScheduleActivityModel.categoria_id == categoria_id)

    acts = (
        await session.execute(
            select(ScheduleActivityModel)
            .where(and_(*conds))
            .order_by(
                ScheduleActivityModel.fecha.asc(),
                ScheduleActivityModel.hora_inicio.asc(),
                ScheduleActivityModel.hora_fin.asc(),
                ScheduleActivityModel.id.asc(),
            )
        )
    ).scalars().all()

    return EventScheduleResponse(
        permitir_solapamiento_cronograma=bool(
            getattr(event_orm, "permitir_solapamiento_cronograma", True)
        ),
        cronograma_hitos_por_dia=_parse_hitos(
            getattr(event_orm, "cronograma_hitos_por_dia", None)
        ),
        categories=[ActivityCategoryResponse.model_validate(c) for c in cats],
        activities=[ScheduleActivityResponse.model_validate(a) for a in acts],
    )


@router.post(
    "/activities",
    response_model=ScheduleActivityResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_activity(
    event_id: int,
    payload: ScheduleActivityCreate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ScheduleActivityResponse:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    event_orm = await _get_event_orm(session, event_id)
    _assert_date_in_camp_range(event_orm, payload.fecha)

    await _check_overlap(
        session,
        event_orm,
        payload.fecha,
        payload.hora_inicio,
        payload.hora_fin,
    )

    if payload.categoria_id is not None:
        cat_exists = (
            await session.execute(
                select(ActivityCategoryModel.id).where(
                    ActivityCategoryModel.id == payload.categoria_id,
                    ActivityCategoryModel.event_id == event_id,
                )
            )
        ).scalar_one_or_none()
        if cat_exists is None:
            raise HTTPException(
                status_code=400, detail="La categoría seleccionada no existe."
            )

    act = ScheduleActivityModel(
        event_id=event_id,
        categoria_id=payload.categoria_id,
        titulo=payload.titulo.strip(),
        descripcion=(payload.descripcion or "").strip() or None,
        fecha=payload.fecha,
        hora_inicio=payload.hora_inicio,
        hora_fin=payload.hora_fin,
        ubicacion=(payload.ubicacion or "").strip() or None,
        responsable=(payload.responsable or "").strip() or None,
        notas=(payload.notas or "").strip() or None,
    )
    session.add(act)
    await session.commit()
    await session.refresh(act)
    return ScheduleActivityResponse.model_validate(act)


@router.patch("/activities/{activity_id}", response_model=ScheduleActivityResponse)
async def update_activity(
    event_id: int,
    activity_id: int,
    payload: ScheduleActivityUpdate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ScheduleActivityResponse:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    event_orm = await _get_event_orm(session, event_id)

    act = (
        await session.execute(
            select(ScheduleActivityModel).where(
                ScheduleActivityModel.id == activity_id,
                ScheduleActivityModel.event_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if act is None:
        raise HTTPException(status_code=404, detail="Actividad no encontrada.")

    next_fecha = payload.fecha if payload.fecha is not None else act.fecha
    _assert_date_in_camp_range(event_orm, next_fecha)
    next_ini = payload.hora_inicio if payload.hora_inicio is not None else act.hora_inicio
    next_fin = payload.hora_fin if payload.hora_fin is not None else act.hora_fin
    if next_fin <= next_ini:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La hora de fin debe ser posterior a la hora de inicio.",
        )

    await _check_overlap(
        session,
        event_orm,
        next_fecha,
        next_ini,
        next_fin,
        exclude_id=activity_id,
    )

    if payload.clear_categoria:
        act.categoria_id = None
    elif payload.categoria_id is not None:
        act.categoria_id = payload.categoria_id
    if payload.titulo is not None:
        act.titulo = payload.titulo.strip()
    if payload.descripcion is not None:
        act.descripcion = payload.descripcion.strip() or None
    act.fecha = next_fecha
    act.hora_inicio = next_ini
    act.hora_fin = next_fin
    if payload.ubicacion is not None:
        act.ubicacion = payload.ubicacion.strip() or None
    if payload.responsable is not None:
        act.responsable = payload.responsable.strip() or None
    if payload.notas is not None:
        act.notas = payload.notas.strip() or None

    await session.commit()
    await session.refresh(act)
    return ScheduleActivityResponse.model_validate(act)


@router.delete(
    "/activities/{activity_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_activity(
    event_id: int,
    activity_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    act = (
        await session.execute(
            select(ScheduleActivityModel).where(
                ScheduleActivityModel.id == activity_id,
                ScheduleActivityModel.event_id == event_id,
            )
        )
    ).scalar_one_or_none()
    if act is None:
        raise HTTPException(status_code=404, detail="Actividad no encontrada.")
    await session.delete(act)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/settings")
async def update_schedule_settings(
    event_id: int,
    payload: ScheduleSettingsUpdate,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> dict:
    await _assert_can_edit_schedule(event_id, current_user, event_service)
    event_orm = await _get_event_orm(session, event_id)
    if payload.permitir_solapamiento_cronograma is not None:
        event_orm.permitir_solapamiento_cronograma = (
            payload.permitir_solapamiento_cronograma
        )
    if payload.cronograma_hitos_por_dia is not None:
        current_hitos = _parse_hitos(
            getattr(event_orm, "cronograma_hitos_por_dia", None)
        )
        for day_iso, icons in payload.cronograma_hitos_por_dia.items():
            if len(icons) == 0:
                current_hitos.pop(day_iso, None)
            else:
                current_hitos[day_iso] = icons[:4]
        event_orm.cronograma_hitos_por_dia = json.dumps(current_hitos)
    await session.commit()
    return {
        "permitir_solapamiento_cronograma": bool(
            event_orm.permitir_solapamiento_cronograma
        ),
        "cronograma_hitos_por_dia": _parse_hitos(
            getattr(event_orm, "cronograma_hitos_por_dia", None)
        ),
    }


@router.get("/pdf")
async def download_schedule_pdf(
    event_id: int,
    event_service: EventService = Depends(get_event_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await event_service.get_event_for_user(event_id, current_user)
    event_orm = await _get_event_orm(session, event_id)
    cats = await _ensure_default_categories(session, event_id)
    cat_map: Dict[int, ActivityCategoryModel] = {c.id: c for c in cats}

    acts = (
        await session.execute(
            select(ScheduleActivityModel)
            .where(ScheduleActivityModel.event_id == event_id)
            .order_by(
                ScheduleActivityModel.fecha.asc(),
                ScheduleActivityModel.hora_inicio.asc(),
                ScheduleActivityModel.hora_fin.asc(),
            )
        )
    ).scalars().all()

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=1.5 * cm,
        rightMargin=1.5 * cm,
        topMargin=1.6 * cm,
        bottomMargin=1.5 * cm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ScheduleTitle",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#1F5E4B"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "ScheduleSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#57534E"),
        spaceAfter=12,
    )
    day_style = ParagraphStyle(
        "ScheduleDay",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#1C1B18"),
        spaceBefore=10,
        spaceAfter=6,
    )

    story = [
        Paragraph(f"Cronograma de Actividades · {event_orm.nombre}", title_style),
        Paragraph(
            f"Iglesia Río de Vida (Río II) · "
            f"{event_orm.fecha_inicio.strftime('%d/%m/%Y')} al {event_orm.fecha_fin.strftime('%d/%m/%Y')}",
            sub_style,
        ),
    ]

    if not acts:
        story.append(
            Paragraph("Aún no hay actividades cargadas en el cronograma.", styles["Normal"])
        )
    else:
        by_day: Dict[date, List[ScheduleActivityModel]] = {}
        for a in acts:
            by_day.setdefault(a.fecha, []).append(a)
        for day_key in sorted(by_day.keys()):
            story.append(Paragraph(day_key.strftime("%d/%m/%Y"), day_style))
            rows = [["Horario", "Actividad", "Categoría", "Lugar / Resp."]]
            for a in by_day[day_key]:
                cat_name = cat_map[a.categoria_id].nombre if a.categoria_id in cat_map else "General"
                meta = " · ".join(
                    p for p in [a.ubicacion or "", a.responsable or ""] if p
                ) or "—"
                rows.append(
                    [
                        f"{a.hora_inicio}–{a.hora_fin}",
                        a.titulo,
                        cat_name,
                        meta,
                    ]
                )
            table = Table(
                rows,
                colWidths=[2.6 * cm, 7.2 * cm, 3.6 * cm, 4.6 * cm],
                repeatRows=1,
            )
            table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8F1EC")),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#1F5E4B")),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D6D3CB")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(table)
            story.append(Spacer(1, 8))

    doc.build(story)
    pdf_bytes = buf.getvalue()
    filename = f"cronograma_evento_{event_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
