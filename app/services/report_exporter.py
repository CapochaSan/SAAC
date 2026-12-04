"""Multi-format PDF (ReportLab) and Excel (.xlsx via openpyxl) report exporters (RF-5.4)."""
from __future__ import annotations

import hashlib
import io
import sys
from typing import Any, List, Sequence, Tuple

from app.core.exceptions import BusinessRuleViolationError
from app.domain.entities import (
    InsuranceRosterEntity,
    KitchenSummaryEntity,
    SubgroupSummaryEntity,
    TransportParticipantEntity,
)
from app.domain.enums import ExportFormat, TipoGrupo

PDF_MEDIA_TYPE = "application/pdf"
XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)


def render_table_pdf(
    *,
    title: str,
    subtitle: str,
    headers: Sequence[str],
    rows: Sequence[Sequence[Any]],
) -> bytes:
    """Render a styled printable PDF table using ReportLab."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib.units import cm
        from reportlab.pdfbase import pdfdoc
        from reportlab.platypus import (
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
    except ImportError as exc:
        raise BusinessRuleViolationError(
            "La librería 'reportlab' no está instalada. Ejecute: pip install reportlab"
        ) from exc

    # Compatibility shim: ReportLab >= 4.2 calls md5(usedforsecurity=False),
    # which was introduced in Python 3.9.
    if sys.version_info < (3, 9):
        _orig_md5 = hashlib.md5

        def _py38_md5(*args: Any, **kwargs: Any) -> Any:
            kwargs.pop("usedforsecurity", None)
            return _orig_md5(*args, **kwargs)

        pdfdoc.md5 = _py38_md5

    buffer = io.BytesIO()
    page_size = landscape(A4) if len(headers) > 5 else A4
    doc = SimpleDocTemplate(
        buffer,
        pagesize=page_size,
        leftMargin=1.5 * cm,
        rightMargin=1.5 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.5 * cm,
        title=title,
    )

    styles = getSampleStyleSheet()
    elements: List[Any] = [
        Paragraph(f"<b>{title}</b>", styles["Title"]),
        Paragraph(subtitle, styles["Normal"]),
        Spacer(1, 0.5 * cm),
    ]

    table_data: List[List[str]] = [list(headers)]
    for row in rows:
        table_data.append(["" if val is None else str(val) for val in row])

    if len(table_data) == 1:
        table_data.append(["Sin registros disponibles"] + [""] * (len(headers) - 1))

    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 9),
                ("ALIGN", (0, 0), (-1, 0), "CENTER"),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 8.5),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#F3F6FA")],
                ),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buffer.getvalue()


def render_table_excel(
    *,
    sheet_name: str,
    title: str,
    subtitle: str,
    headers: Sequence[str],
    rows: Sequence[Sequence[Any]],
) -> bytes:
    """Render a styled Excel (.xlsx) workbook using openpyxl."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
        from openpyxl.utils import get_column_letter
    except ImportError as exc:
        raise BusinessRuleViolationError(
            "La librería 'openpyxl' no está instalada. Ejecute: pip install openpyxl"
        ) from exc

    wb = Workbook()
    ws = wb.active
    ws.title = sheet_name[:31]

    # Title banner
    ws.cell(row=1, column=1, value=title).font = Font(
        name="Calibri", size=14, bold=True, color="1E3A5F"
    )
    ws.cell(row=2, column=1, value=subtitle).font = Font(
        name="Calibri", size=10, italic=True, color="475569"
    )

    header_row_idx = 4
    header_fill = PatternFill(
        start_color="1E3A5F", end_color="1E3A5F", fill_type="solid"
    )
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    thin_side = Side(border_style="thin", color="CBD5E1")
    cell_border = Border(
        left=thin_side, right=thin_side, top=thin_side, bottom=thin_side
    )

    col_widths = [len(str(h)) for h in headers]

    for col_idx, header_text in enumerate(headers, start=1):
        cell = ws.cell(row=header_row_idx, column=col_idx, value=header_text)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = cell_border

    for row_offset, row_values in enumerate(rows, start=1):
        row_idx = header_row_idx + row_offset
        for col_idx, val in enumerate(row_values, start=1):
            display_val = "" if val is None else val
            cell = ws.cell(row=row_idx, column=col_idx, value=display_val)
            cell.border = cell_border
            cell.alignment = Alignment(vertical="center")
            col_widths[col_idx - 1] = max(
                col_widths[col_idx - 1], len(str(display_val))
            )

    for col_idx, width in enumerate(col_widths, start=1):
        col_letter = get_column_letter(col_idx)
        ws.column_dimensions[col_letter].width = min(max(width + 4, 12), 48)

    ws.freeze_panes = ws.cell(row=header_row_idx + 1, column=1)

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def export_insurance_roster(
    roster: InsuranceRosterEntity, export_format: ExportFormat
) -> Tuple[str, str, bytes]:
    """Export the Insurance Roster (Planilla para el Seguro) to PDF or Excel."""
    headers = [
        "N° de Orden",
        "Apellido y Nombre",
        "DNI",
        "Fecha de Nacimiento",
        "Edad",
    ]
    rows = [
        [
            row.numero_orden,
            row.apellido_nombre,
            row.dni,
            row.fecha_nacimiento.strftime("%d/%m/%Y"),
            row.edad,
        ]
        for row in roster.filas
    ]
    title = f"Planilla para el Seguro - {roster.evento_nombre}"
    subtitle = (
        f"Período: {roster.fecha_inicio.strftime('%d/%m/%Y')} al "
        f"{roster.fecha_fin.strftime('%d/%m/%Y')} | "
        f"Total asegurados: {roster.total_asegurados}"
    )

    if export_format == ExportFormat.PDF:
        content = render_table_pdf(
            title=title, subtitle=subtitle, headers=headers, rows=rows
        )
        return (
            f"planilla_seguro_evento_{roster.evento_id}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

    content = render_table_excel(
        sheet_name="Planilla Seguro",
        title=title,
        subtitle=subtitle,
        headers=headers,
        rows=rows,
    )
    return (
        f"planilla_seguro_evento_{roster.evento_id}.xlsx",
        XLSX_MEDIA_TYPE,
        content,
    )


def export_transport_roster(
    evento_id: int,
    evento_nombre: str,
    participants: Sequence[TransportParticipantEntity],
    export_format: ExportFormat,
) -> Tuple[str, str, bytes]:
    """Export the bus transport roster (Ida / Vuelta) to PDF or Excel."""
    headers = [
        "N°",
        "Apellido y Nombre",
        "DNI",
        "Rol",
        "Viaja IDA",
        "Check-in IDA",
        "Viaja VUELTA",
        "Check-in VUELTA",
        "Tutor / Teléfono",
    ]
    rows = [
        [
            idx,
            p.nombre_completo,
            p.dni,
            p.rol_evento.value,
            "SI" if p.viaja_ida else "NO",
            "OK" if p.check_in_ida else "-",
            "SI" if p.viaja_vuelta else "NO",
            "OK" if p.check_in_vuelta else "-",
            " - ".join(
                part for part in (p.tutor_nombre, p.tutor_telefono) if part
            ),
        ]
        for idx, p in enumerate(participants, start=1)
    ]
    total_ida = sum(1 for p in participants if p.viaja_ida)
    total_vuelta = sum(1 for p in participants if p.viaja_vuelta)
    title = f"Listado de Colectivo Ida/Vuelta - {evento_nombre}"
    subtitle = (
        f"Total inscriptos: {len(participants)} | "
        f"Viajan IDA: {total_ida} | Viajan VUELTA: {total_vuelta}"
    )

    if export_format == ExportFormat.PDF:
        content = render_table_pdf(
            title=title, subtitle=subtitle, headers=headers, rows=rows
        )
        return (
            f"logistica_colectivo_evento_{evento_id}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

    content = render_table_excel(
        sheet_name="Colectivo",
        title=title,
        subtitle=subtitle,
        headers=headers,
        rows=rows,
    )
    return (
        f"logistica_colectivo_evento_{evento_id}.xlsx",
        XLSX_MEDIA_TYPE,
        content,
    )


def export_subgroups_report(
    evento_id: int,
    evento_nombre: str,
    tipo_grupo: TipoGrupo,
    groups: Sequence[SubgroupSummaryEntity],
    export_format: ExportFormat,
) -> Tuple[str, str, bytes]:
    """Export formed subgroups (Teams, Rooms, Devotionals, Service) to PDF or Excel."""
    headers = [
        "Grupo",
        "Apellido y Nombre",
        "DNI",
        "Sexo",
        "Edad",
        "Rol",
        "Capitán",
        "Notas",
    ]
    rows: List[List[Any]] = []
    for group in groups:
        for member in group.integrantes:
            rows.append(
                [
                    group.nombre_grupo,
                    member.nombre_completo,
                    member.dni,
                    member.sexo.value,
                    member.edad,
                    member.rol_evento.value,
                    "C" if member.es_capitan else "",
                    member.notas or "",
                ]
            )

    title = f"Sub-grupos ({tipo_grupo.value}) - {evento_nombre}"
    subtitle = f"Total grupos: {len(groups)} | Total asignados: {len(rows)}"

    if export_format == ExportFormat.PDF:
        content = render_table_pdf(
            title=title, subtitle=subtitle, headers=headers, rows=rows
        )
        return (
            f"subgrupos_{tipo_grupo.value.lower()}_evento_{evento_id}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

    content = render_table_excel(
        sheet_name=tipo_grupo.value[:31],
        title=title,
        subtitle=subtitle,
        headers=headers,
        rows=rows,
    )
    return (
        f"subgrupos_{tipo_grupo.value.lower()}_evento_{evento_id}.xlsx",
        XLSX_MEDIA_TYPE,
        content,
    )


def export_kitchen_summary(
    summary: KitchenSummaryEntity, export_format: ExportFormat
) -> Tuple[str, str, bytes]:
    """Export the consolidated Kitchen summary (special menus & food allergies) to PDF or Excel."""
    headers = [
        "N°",
        "Apellido y Nombre",
        "DNI",
        "Edad",
        "Rol",
        "Menú Especial",
        "Restricciones Alimentarias",
        "Alergias",
        "Contacto Emergencia",
    ]
    rows = [
        [
            idx,
            p.nombre_completo,
            p.dni,
            p.edad,
            p.rol_evento.value,
            p.menu_especial or "-",
            p.restricciones_alimentarias or "-",
            p.alergias or "-",
            " - ".join(
                part
                for part in (p.tutor_nombre, p.tutor_telefono_emergencia)
                if part
            ),
        ]
        for idx, p in enumerate(summary.participantes, start=1)
    ]
    title = f"Reporte Consolidado de Cocina - {summary.evento_nombre}"
    subtitle = (
        f"Total inscriptos: {summary.total_inscriptos} | "
        f"Con menú especial / restricciones: {summary.total_con_restricciones_o_menu_especial}"
    )

    if export_format == ExportFormat.PDF:
        content = render_table_pdf(
            title=title, subtitle=subtitle, headers=headers, rows=rows
        )
        return (
            f"reporte_cocina_evento_{summary.evento_id}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

    content = render_table_excel(
        sheet_name="Cocina",
        title=title,
        subtitle=subtitle,
        headers=headers,
        rows=rows,
    )
    return (
        f"reporte_cocina_evento_{summary.evento_id}.xlsx",
        XLSX_MEDIA_TYPE,
        content,
    )
