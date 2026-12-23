"""Multi-format PDF (ReportLab) and Excel (.xlsx via openpyxl) report exporters (RF-5.4)."""
from __future__ import annotations

import hashlib
import io
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.exceptions import BusinessRuleViolationError
from app.domain.entities import (
    EventFinancialSummaryEntity,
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
    col_width_weights: Optional[Sequence[float]] = None,
) -> bytes:
    """Render a styled printable PDF table using ReportLab with automatic word-wrapping so columns never overflow."""
    try:
        from xml.sax.saxutils import escape as xml_escape
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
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
    margin = 1.2 * cm
    doc = SimpleDocTemplate(
        buffer,
        pagesize=page_size,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
        title=title,
    )

    styles = getSampleStyleSheet()
    header_style = ParagraphStyle(
        "SaacTableHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.0,
        leading=10.0,
        textColor=colors.whitesmoke,
        alignment=1,  # Center
    )
    cell_style = ParagraphStyle(
        "SaacTableCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.8,
        leading=9.8,
        textColor=colors.HexColor("#1C1917"),
        wordWrap="LTR",
    )

    elements: List[Any] = [
        Paragraph(f"<b>{xml_escape(title)}</b>", styles["Title"]),
        Paragraph(xml_escape(subtitle), styles["Normal"]),
        Spacer(1, 0.4 * cm),
    ]

    num_cols = max(1, len(headers))
    if col_width_weights and len(col_width_weights) == num_cols:
        weights = list(col_width_weights)
    else:
        # Derive smart proportional weights from header/content lengths (clamped so no column dominates)
        weights = []
        for c_idx in range(num_cols):
            sample_lens = [len(str(headers[c_idx]))]
            for row in rows[:40]:
                if c_idx < len(row) and row[c_idx] is not None:
                    sample_lens.append(min(len(str(row[c_idx])), 36))
            avg_len = max(4.0, sum(sample_lens) / len(sample_lens))
            weights.append(min(max(avg_len, 4.0), 28.0))
    total_weight = sum(weights) or 1.0
    col_widths = [(w / total_weight) * doc.width for w in weights]

    table_data: List[List[Any]] = [
        [Paragraph(xml_escape(str(h)), header_style) for h in headers]
    ]
    for row in rows:
        table_data.append(
            [
                Paragraph(
                    xml_escape("" if val is None else str(val)).replace("\n", "<br/>"),
                    cell_style,
                )
                for val in row
            ]
        )

    if len(table_data) == 1:
        table_data.append(
            [Paragraph("Sin registros disponibles", cell_style)]
            + [Paragraph("", cell_style)] * (num_cols - 1)
        )

    table = Table(table_data, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                ("TOPPADDING", (0, 0), (-1, 0), 6),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#F3F6FA")],
                ),
                ("GRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#CBD5E1")),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 1), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 4),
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
            title=title,
            subtitle=subtitle,
            headers=headers,
            rows=rows,
            col_width_weights=[4, 17, 9, 5, 8, 15, 18, 14, 14],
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
            title=title,
            subtitle=subtitle,
            headers=headers,
            rows=rows,
            col_width_weights=[4, 17, 9, 5, 8, 15, 18, 14, 14],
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


def export_vehicles_transport_roster(
    evento_id: int,
    evento_nombre: str,
    vehicles_rows: Sequence[Dict[str, Any]],
    single_vehicle_label: Optional[str],
    tramo: str,
    export_format: ExportFormat,
) -> Tuple[str, str, bytes]:
    """Export transport roster filtered by selected vehicles and tramo (PDF or Excel)."""
    tramo_norm = (tramo or "AMBOS").strip().upper()
    if tramo_norm not in ("AMBOS", "IDA", "VUELTA"):
        tramo_norm = "AMBOS"

    include_vehicle_col = single_vehicle_label is None
    headers: List[str] = ["N°"]
    if include_vehicle_col:
        headers.append("Vehículo")
    headers.extend(["Apellido y Nombre", "DNI", "Rol"])
    if tramo_norm == "AMBOS":
        headers.extend(["Tramo", "Subió"])
    else:
        headers.append(f"Subió ({tramo_norm})")
    headers.append("Tutor / Teléfono")

    rows: List[List[Any]] = []
    for idx, item in enumerate(vehicles_rows, start=1):
        row: List[Any] = [idx]
        if include_vehicle_col:
            row.append(item.get("vehiculo_nombre", "-"))
        row.extend(
            [
                item.get("nombre_completo", ""),
                item.get("dni", ""),
                item.get("rol_evento", ""),
            ]
        )
        if tramo_norm == "AMBOS":
            row.append(item.get("tramo", ""))
        row.append("SI" if item.get("subio") else "NO")
        row.append(item.get("tutor", "") or "-")
        rows.append(row)

    if single_vehicle_label:
        title = f"Lista de Pasajeros - {single_vehicle_label}"
    else:
        title = f"Planilla de Transporte ({tramo_norm}) - {evento_nombre}"

    subtitle = f"Evento: {evento_nombre} | Tramo: {tramo_norm} | Total pasajeros: {len(rows)}"

    if export_format == ExportFormat.PDF:
        weights = (
            [4, 16, 22, 10, 9, 8, 7, 24]
            if (include_vehicle_col and tramo_norm == "AMBOS")
            else [4, 18, 25, 11, 10, 8, 24]
            if include_vehicle_col
            else [4, 26, 12, 10, 9, 8, 31]
            if tramo_norm == "AMBOS"
            else [4, 28, 12, 11, 10, 35]
        )
        content = render_table_pdf(
            title=title,
            subtitle=subtitle,
            headers=headers,
            rows=rows,
            col_width_weights=weights,
        )
        return (
            f"transporte_evento_{evento_id}_{tramo_norm.lower()}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

    content = render_table_excel(
        sheet_name="Transporte",
        title=title,
        subtitle=subtitle,
        headers=headers,
        rows=rows,
    )
    return (
        f"transporte_evento_{evento_id}_{tramo_norm.lower()}.xlsx",
        XLSX_MEDIA_TYPE,
        content,
    )


def _safe_hex_color(value: Optional[str], default: str = "#1F5E4B") -> str:
    if not value:
        return default
    cleaned = value.strip()
    if len(cleaned) == 7 and cleaned.startswith("#"):
        try:
            int(cleaned[1:], 16)
            return cleaned
        except ValueError:
            return default
    return default


def _render_teams_colored_pdf(
    *,
    evento_nombre: str,
    groups: Sequence[SubgroupSummaryEntity],
) -> bytes:
    """Render a printable, color-coded Competition Teams PDF respecting each team's color & captains."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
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

    if sys.version_info < (3, 9):
        _orig_md5 = hashlib.md5

        def _py38_md5(*args: Any, **kwargs: Any) -> Any:
            kwargs.pop("usedforsecurity", None)
            return _orig_md5(*args, **kwargs)

        pdfdoc.md5 = _py38_md5

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=1.5 * cm,
        rightMargin=1.5 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.5 * cm,
        title=f"Equipos de Competición - {evento_nombre}",
    )
    styles = getSampleStyleSheet()
    default_palette = ["#EF4444", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"]

    total_members = sum(g.total_integrantes for g in groups)
    elements: List[Any] = [
        Paragraph(f"<b>Equipos de Competición — {evento_nombre}</b>", styles["Title"]),
        Paragraph(
            f"Total equipos: {len(groups)} | Total integrantes asignados: {total_members}",
            styles["Normal"],
        ),
        Spacer(1, 0.5 * cm),
    ]

    if not groups:
        elements.append(Paragraph("No hay equipos conformados todavía.", styles["Normal"]))
    else:
        for idx, group in enumerate(groups):
            team_hex = _safe_hex_color(
                group.color, default=default_palette[idx % len(default_palette)]
            )
            captains_str = (
                ", ".join(group.capitanes) if group.capitanes else "Sin designar"
            )

            # Team Banner Header
            banner = Table(
                [
                    [
                        f"{group.nombre_grupo.upper()}  ({group.total_integrantes} integrantes · M: {group.cantidad_masculino} / F: {group.cantidad_femenino})",
                        f"Capitanes (C): {captains_str}",
                    ]
                ],
                colWidths=[10.5 * cm, 7.5 * cm],
            )
            banner.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(team_hex)),
                        ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                        ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                        ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                        ("TOPPADDING", (0, 0), (-1, -1), 7),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                        ("LEFTPADDING", (0, 0), (-1, -1), 8),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ]
                )
            )
            elements.append(banner)

            rows_data: List[List[str]] = [["N°", "Apellido y Nombre", "Sexo", "Edad", "Rol", "Capitán"]]
            for m_idx, member in enumerate(group.integrantes, start=1):
                rows_data.append(
                    [
                        str(m_idx),
                        member.nombre_completo,
                        member.sexo.value,
                        str(member.edad),
                        member.rol_evento.value,
                        "(C) CAPITÁN" if member.es_capitan else "",
                    ]
                )

            roster_table = Table(
                rows_data,
                repeatRows=1,
                colWidths=[1.1 * cm, 7.8 * cm, 1.5 * cm, 1.5 * cm, 3.2 * cm, 2.9 * cm],
            )
            t_style = [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 8.5),
                ("ALIGN", (0, 0), (0, -1), "CENTER"),
                ("ALIGN", (2, 0), (3, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor(team_hex)),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
            for r_i, member in enumerate(group.integrantes, start=1):
                if member.es_capitan:
                    t_style.append(("FONTNAME", (0, r_i), (-1, r_i), "Helvetica-Bold"))
                    t_style.append(
                        ("BACKGROUND", (0, r_i), (-1, r_i), colors.HexColor("#FEF3C7"))
                    )
            roster_table.setStyle(TableStyle(t_style))
            elements.append(roster_table)
            elements.append(Spacer(1, 0.55 * cm))

    doc.build(elements)
    return buffer.getvalue()


def export_subgroups_report(
    evento_id: int,
    evento_nombre: str,
    tipo_grupo: TipoGrupo,
    groups: Sequence[SubgroupSummaryEntity],
    export_format: ExportFormat,
) -> Tuple[str, str, bytes]:
    """Export formed subgroups (Teams, Rooms, Devotionals, Service) to PDF or Excel."""
    if export_format == ExportFormat.PDF and tipo_grupo == TipoGrupo.EQUIPO_COMPETICION:
        content = _render_teams_colored_pdf(
            evento_nombre=evento_nombre, groups=groups
        )
        return (
            f"equipos_competicion_evento_{evento_id}.pdf",
            PDF_MEDIA_TYPE,
            content,
        )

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
            title=title,
            subtitle=subtitle,
            headers=headers,
            rows=rows,
            col_width_weights=[4, 17, 9, 5, 8, 15, 18, 14, 14],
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
            title=title,
            subtitle=subtitle,
            headers=headers,
            rows=rows,
            col_width_weights=[4, 17, 9, 5, 8, 15, 18, 14, 14],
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


def _fmt_ars(val: Any) -> str:
    try:
        num = float(val or 0)
    except (TypeError, ValueError):
        num = 0.0
    formatted = f"{num:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"$ {formatted}"


def export_financial_summary_report(
    summary: EventFinancialSummaryEntity,
    pending_items: Sequence[Dict[str, Any]],
    export_format: ExportFormat,
) -> Tuple[str, str, bytes]:
    """Export an Executive Financial Summary (Ingresos, Egresos, Caja Neta & Deudores) to PDF or Excel."""
    if export_format == ExportFormat.XLSX:
        headers = [
            "Participante",
            "DNI",
            "Rol",
            "Estado Pago",
            "Tarifa Asignada",
            "Total Acreditado",
            "Saldo Faltante",
        ]
        rows = [
            [
                item["nombre_completo"],
                item["dni"],
                getattr(item["rol_evento"], "value", str(item["rol_evento"])),
                getattr(item["estado_pago"], "value", str(item["estado_pago"])),
                float(item["tarifa_asignada"]),
                float(item["total_acreditado"]),
                float(item["saldo_faltante"]),
            ]
            for item in pending_items
        ]
        content = render_table_excel(
            sheet_name="Resumen Financiero",
            title=f"Reporte Financiero Resumido - {summary.evento_nombre}",
            subtitle=(
                f"Ingresos: {_fmt_ars(summary.total_ingresos)} | "
                f"Egresos: {_fmt_ars(summary.total_egresos)} | "
                f"Balance Neto Caja: {_fmt_ars(summary.balance_neto_caja)}"
            ),
            headers=headers,
            rows=rows,
        )
        return (
            f"reporte_financiero_evento_{summary.evento_id}.xlsx",
            XLSX_MEDIA_TYPE,
            content,
        )

    # Rich Multi-Section Executive Financial PDF
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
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

    if sys.version_info < (3, 9):
        _orig_md5 = hashlib.md5

        def _py38_md5(*args: Any, **kwargs: Any) -> Any:
            kwargs.pop("usedforsecurity", None)
            return _orig_md5(*args, **kwargs)

        pdfdoc.md5 = _py38_md5

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=1.5 * cm,
        rightMargin=1.5 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.5 * cm,
        title=f"Reporte Financiero - {summary.evento_nombre}",
    )
    styles = getSampleStyleSheet()
    elements: List[Any] = [
        Paragraph(
            f"<b>Reporte Financiero Resumido — {summary.evento_nombre}</b>",
            styles["Title"],
        ),
        Paragraph(
            f"Inscriptos: {summary.total_inscriptos} | Arancel Base: {_fmt_ars(summary.costo_base)} | "
            f"Ejecución Presupuesto: {summary.porcentaje_ejecucion_presupuesto}%",
            styles["Normal"],
        ),
        Spacer(1, 0.45 * cm),
    ]

    # Section 1: Consolidated Balance Table
    elements.append(Paragraph("<b>1. Resumen General de Caja y Presupuesto</b>", styles["Heading3"]))
    kpi_rows = [
        ["Indicador", "Monto (ARS)"],
        ["Meta Presupuestaria Teórica", _fmt_ars(summary.presupuesto_total_evento)],
        ["Pagos Directos (Efectivo + Transferencias)", _fmt_ars(summary.total_pagos_directos)],
        ["  · Efectivo", _fmt_ars(summary.total_efectivo)],
        ["  · Transferencias", _fmt_ars(summary.total_transferencias)],
        ["Créditos por Ventas de Autogestión", _fmt_ars(summary.total_ventas_autogestion)],
        ["Pozo de Ofrendas (Total / Asignado)", f"{_fmt_ars(summary.total_ofrendas_pozo)} / {_fmt_ars(summary.total_ofrendas_asignadas)}"],
        ["TOTAL INGRESOS (Directos + Ventas + Ofrendas)", _fmt_ars(summary.total_ingresos)],
        ["TOTAL EGRESOS (Gastos Operativos)", _fmt_ars(summary.total_egresos)],
        ["BALANCE NETO EN CAJA (Ingresos Directos - Egresos)", _fmt_ars(summary.balance_neto_caja)],
        ["Saldo Pendiente de Cobro (Inscripciones)", _fmt_ars(summary.saldo_pendiente_global)],
    ]
    kpi_table = Table(kpi_rows, colWidths=[12.0 * cm, 6.0 * cm])
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F5E4B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (1, 1), (1, -1), "RIGHT"),
                ("FONTNAME", (0, 7), (-1, 9), "Helvetica-Bold"),
                ("BACKGROUND", (0, 9), (-1, 9), colors.HexColor("#ECFDF5")),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(kpi_table)
    elements.append(Spacer(1, 0.5 * cm))

    # Section 2: Expenses by Category
    elements.append(Paragraph("<b>2. Desglose de Egresos por Categoría</b>", styles["Heading3"]))
    exp_rows = [["Categoría", "Monto (ARS)"]]
    for cat, val in (summary.egresos_por_categoria or {}).items():
        exp_rows.append([cat, _fmt_ars(val)])
    if len(exp_rows) == 1:
        exp_rows.append(["Sin egresos registrados", _fmt_ars(0)])
    exp_table = Table(exp_rows, colWidths=[12.0 * cm, 6.0 * cm])
    exp_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#C85A32")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (1, 1), (1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(exp_table)
    elements.append(Spacer(1, 0.5 * cm))

    # Section 3: Pending Balances Table
    elements.append(
        Paragraph(
            f"<b>3. Participantes con Saldo Pendiente ({len(pending_items)})</b>",
            styles["Heading3"],
        )
    )
    p_rows: List[List[str]] = [["Nombre y Apellido", "DNI", "Tarifa", "Acreditado", "Falta"]]
    for item in pending_items:
        p_rows.append(
            [
                str(item["nombre_completo"]),
                str(item["dni"]),
                _fmt_ars(item["tarifa_asignada"]),
                _fmt_ars(item["total_acreditado"]),
                _fmt_ars(item["saldo_faltante"]),
            ]
        )
    if len(p_rows) == 1:
        p_rows.append(["¡Todos los participantes están al día!", "-", "-", "-", "-"])
    p_table = Table(
        p_rows,
        repeatRows=1,
        colWidths=[6.8 * cm, 2.5 * cm, 2.9 * cm, 2.9 * cm, 2.9 * cm],
    )
    p_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (2, 1), (4, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#F8FAFC")],
                ),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(p_table)

    doc.build(elements)
    return (
        f"reporte_financiero_evento_{summary.evento_id}.pdf",
        PDF_MEDIA_TYPE,
        buffer.getvalue(),
    )


def render_payment_receipt_pdf(
    *,
    receipt_number: str,
    evento_nombre: str,
    fecha_texto: str,
    persona_nombre: str,
    persona_dni: str,
    concepto: str,
    monto_texto: str,
    metodo_pago: str,
    registrado_por: str,
    saldo_restante_texto: Optional[str] = None,
    ticket_format: str = "a4",
) -> Tuple[str, str, bytes]:
    """Render an internal non-fiscal payment receipt PDF in A4 or 80mm thermal ticket format."""
    try:
        from pathlib import Path
        from reportlab.lib import colors
        from reportlab.lib.enums import TA_CENTER
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.pdfbase import pdfdoc
        from reportlab.platypus import (
            Image as RLImage,
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
    except ImportError as exc:
        raise BusinessRuleViolationError(
            "ReportLab no está instalado en el servidor para generar comprobantes."
        ) from exc

    if sys.version_info < (3, 9):
        _orig_md5 = hashlib.md5

        def _py38_md5(*args: Any, **kwargs: Any) -> Any:
            kwargs.pop("usedforsecurity", None)
            return _orig_md5(*args, **kwargs)

        pdfdoc.md5 = _py38_md5

    is_ticket = (ticket_format or "").strip().lower() == "80mm"
    pagesize = (80 * mm, 175 * mm) if is_ticket else A4
    margin = 5 * mm if is_ticket else 18 * mm

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=pagesize,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReceiptTitle",
        parent=styles["Heading2"],
        alignment=TA_CENTER,
        fontSize=10 if is_ticket else 14,
        leading=12 if is_ticket else 18,
        textColor=colors.HexColor("#1F5E4B"),
        spaceAfter=2,
    )
    sub_style = ParagraphStyle(
        "ReceiptSub",
        parent=styles["Normal"],
        alignment=TA_CENTER,
        fontSize=7.5 if is_ticket else 9.5,
        leading=10 if is_ticket else 13,
        textColor=colors.HexColor("#57534E"),
        spaceAfter=6,
    )
    label_style = ParagraphStyle(
        "ReceiptLabel",
        parent=styles["Normal"],
        fontSize=7.5 if is_ticket else 9.5,
        leading=10 if is_ticket else 13,
        textColor=colors.HexColor("#57534E"),
    )
    value_style = ParagraphStyle(
        "ReceiptValue",
        parent=styles["Normal"],
        fontSize=8 if is_ticket else 10,
        leading=10.5 if is_ticket else 14,
        textColor=colors.HexColor("#1C1917"),
    )

    elements: List[Any] = []

    logo_path = (
        Path(__file__).resolve().parents[2]
        / "frontend"
        / "public"
        / "brand"
        / "logo-crema-claro.png"
    )
    if logo_path.exists():
        try:
            logo_size = 14 * mm if is_ticket else 22 * mm
            img = RLImage(str(logo_path), width=logo_size, height=logo_size)
            img.hAlign = "CENTER"
            elements.append(img)
            elements.append(Spacer(1, 2 * mm))
        except Exception:
            pass

    elements.append(Paragraph("Iglesia Río de Vida · Río II", title_style))
    elements.append(
        Paragraph(
            f"COMPROBANTE INTERNO DE PAGO<br/><b>{receipt_number}</b>",
            sub_style,
        )
    )

    rows_data = [
        [Paragraph("<b>Campamento:</b>", label_style), Paragraph(evento_nombre, value_style)],
        [Paragraph("<b>Fecha:</b>", label_style), Paragraph(fecha_texto, value_style)],
        [Paragraph("<b>Participante:</b>", label_style), Paragraph(persona_nombre, value_style)],
        [Paragraph("<b>DNI:</b>", label_style), Paragraph(persona_dni, value_style)],
        [Paragraph("<b>Concepto:</b>", label_style), Paragraph(concepto, value_style)],
        [Paragraph("<b>Medio de pago:</b>", label_style), Paragraph(metodo_pago, value_style)],
        [Paragraph("<b>Monto abonado:</b>", label_style), Paragraph(f"<b>{monto_texto}</b>", value_style)],
    ]
    if saldo_restante_texto is not None:
        rows_data.append(
            [
                Paragraph("<b>Saldo restante:</b>", label_style),
                Paragraph(saldo_restante_texto, value_style),
            ]
        )
    rows_data.append(
        [Paragraph("<b>Registrado por:</b>", label_style), Paragraph(registrado_por, value_style)]
    )

    col_widths = (
        [26 * mm, 44 * mm] if is_ticket else [45 * mm, 125 * mm]
    )
    table = Table(rows_data, colWidths=col_widths)
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, 0), (-1, -1), 0.3, colors.HexColor("#E7E5E4")),
                ("TOPPADDING", (0, 0), (-1, -1), 3 if is_ticket else 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 if is_ticket else 5),
                ("BACKGROUND", (0, 6), (-1, 6), colors.HexColor("#EEF6F3")),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 5 * mm))
    elements.append(
        Paragraph(
            "Documento interno no fiscal · SAAC Ecosistema RDV",
            sub_style,
        )
    )

    doc.build(elements)
    suffix = "ticket_80mm" if is_ticket else "comprobante_a4"
    return (
        f"{receipt_number.lower()}_{suffix}.pdf",
        PDF_MEDIA_TYPE,
        buffer.getvalue(),
    )
