from decimal import Decimal

from app.domain.entities import (
    EventFinancialSummaryEntity,
    GroupMemberEntity,
    SubgroupSummaryEntity,
)
from app.domain.enums import (
    ExportFormat,
    RolEvento,
    Sexo,
    TipoGrupo,
)
from app.schemas.subgroups import TeamRenameRequest
from app.services.report_exporter import (
    export_financial_summary_report,
    export_subgroups_report,
)


def test_team_rename_schema_accepts_color() -> None:
    req = TeamRenameRequest(nuevo_nombre="Equipo Rojo", color="#EF4444")
    assert req.nuevo_nombre == "Equipo Rojo"
    assert req.color == "#EF4444"


def test_colored_teams_pdf_export_generates_valid_pdf() -> None:
    team = SubgroupSummaryEntity(
        tipo_grupo=TipoGrupo.EQUIPO_COMPETICION,
        nombre_grupo="Los Leones",
        color="#EF4444",
        total_integrantes=1,
        cantidad_masculino=0,
        cantidad_femenino=1,
        cantidad_otro=0,
        capitanes=["Talarn Josefina"],
        integrantes=[
            GroupMemberEntity(
                asignacion_id=1,
                inscripcion_id=10,
                persona_id=100,
                dni="50520694",
                nombre_completo="Talarn Josefina",
                sexo=Sexo.FEMENINO,
                edad=16,
                rol_evento=RolEvento.ACAMPANTE,
                es_capitan=True,
            )
        ],
    )
    filename, media_type, pdf_bytes = export_subgroups_report(
        evento_id=1,
        evento_nombre="Campa Ados 2026",
        tipo_grupo=TipoGrupo.EQUIPO_COMPETICION,
        groups=[team],
        export_format=ExportFormat.PDF,
    )
    assert filename.endswith(".pdf")
    assert media_type == "application/pdf"
    assert pdf_bytes.startswith(b"%PDF")


def test_financial_summary_pdf_export_generates_valid_pdf() -> None:
    summary = EventFinancialSummaryEntity(
        evento_id=1,
        evento_nombre="Campa Ados 2026",
        costo_base=Decimal("140000.00"),
        total_inscriptos=53,
        presupuesto_total_evento=Decimal("5000000.00"),
        total_efectivo=Decimal("1000000.00"),
        total_transferencias=Decimal("1395000.00"),
        total_pagos_directos=Decimal("2395000.00"),
        total_ventas_autogestion=Decimal("1035000.00"),
        total_ofrendas_pozo=Decimal("950000.00"),
        total_ofrendas_asignadas=Decimal("915000.00"),
        total_ofrendas_sin_asignar=Decimal("35000.00"),
        total_recaudado_imputado=Decimal("4345000.00"),
        saldo_pendiente_global=Decimal("655000.00"),
        porcentaje_ejecucion_presupuesto=Decimal("86.90"),
        total_ingresos=Decimal("4380000.00"),
        total_egresos=Decimal("800000.00"),
        balance_neto_caja=Decimal("1595000.00"),
        egresos_efectivo=Decimal("300000.00"),
        egresos_transferencia=Decimal("500000.00"),
        egresos_por_categoria={"TRANSPORTE": Decimal("500000.00"), "ALIMENTACION": Decimal("300000.00")},
    )
    pending = [
        {
            "nombre_completo": "Aguirre Fatala, Bianca Martina",
            "dni": "51451244",
            "rol_evento": RolEvento.ACAMPANTE,
            "estado_pago": "SIN_SALDO_A_FAVOR",
            "tarifa_asignada": Decimal("140000.00"),
            "total_acreditado": Decimal("0.00"),
            "saldo_faltante": Decimal("140000.00"),
        }
    ]
    filename, media_type, pdf_bytes = export_financial_summary_report(
        summary, pending, ExportFormat.PDF
    )
    assert filename.endswith(".pdf")
    assert media_type == "application/pdf"
    assert pdf_bytes.startswith(b"%PDF")
