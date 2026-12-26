"""Excel (.xlsx) & CSV mass-ingestion engine for SAAC official camp spreadsheets.

Supports multi-sheet Excel workbooks AND concatenated multi-section CSV exports
covering:
  1. Planilla para el Seguro (master DNI directory, roles, sex, birthdates)
  2. LISTA DE ADOLESCENTES (tariffs, direct payments, sales credits, offerings)
  3. Logística de Colectivo (Ida / Vuelta)
  4. Equipos / Sub-grupos (side-by-side Equipo 1 / Equipo 2 with Captain (C))
  5. Caja / Movimientos (unassigned offerings pool detection)
  6. Respuestas de Google Forms / Fichas Médicas (health, allergies, diet, DNI URLs)
"""
from __future__ import annotations

import csv
import io
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BusinessRuleViolationError, EntityNotFoundError
from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    GroupAssignmentEntity,
    MedicalRecordEntity,
    OfferingAssignmentEntity,
    OfferingFundEntity,
    PaymentEntity,
    PersonEntity,
    SalesCreditEntity,
    TransportLogisticsEntity,
)
from app.domain.enums import (
    EstadoInscripcion,
    GrupoSanguineo,
    MetodoPago,
    RolEvento,
    Sexo,
    TipoGrupo,
)
from app.domain.financial_rules import (
    ZERO,
    calculate_role_tariff,
    calculate_sales_credit_percentage,
    classify_payment_status,
    quantize_money,
)
from app.domain.value_objects import DNI
from app.repositories.sqlalchemy.enrollment_repository import (
    SQLAlchemyEnrollmentRepository,
)
from app.repositories.sqlalchemy.event_repository import (
    SQLAlchemyEventRepository,
)
from app.repositories.sqlalchemy.financial_repository import (
    SQLAlchemyFinancialRepository,
)
from app.repositories.sqlalchemy.logistics_repository import (
    SQLAlchemyLogisticsRepository,
)
from app.repositories.sqlalchemy.medical_repository import (
    SQLAlchemyMedicalRecordRepository,
)
from app.repositories.sqlalchemy.person_repository import (
    SQLAlchemyPersonRepository,
)
from app.repositories.sqlalchemy.subgroup_repository import (
    SQLAlchemySubgroupRepository,
)
from app.services.medical_service import has_meaningful_text
from app.utils.phone import sanitize_phone

_TEST_DNIS = {"33333333", "11111111", "00000000", "12345678"}

_EXTRA_NEGATIVE_ANSWERS = {
    "nop",
    "nao",
    "no tengo",
    "no tiene",
    "no, come de todo",
    "no come de todo",
    "no ninguna",
}


@dataclass
class ImportReport:
    evento_id: int
    evento_nombre: str
    personas_creadas: int = 0
    personas_actualizadas: int = 0
    inscripciones_creadas: int = 0
    inscripciones_actualizadas: int = 0
    fichas_medicas_actualizadas: int = 0
    registros_financieros_cargados: int = 0
    asignaciones_grupos_cargadas: int = 0
    registros_transporte_cargados: int = 0
    errores: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "evento_id": self.evento_id,
            "evento_nombre": self.evento_nombre,
            "personas_creadas": self.personas_creadas,
            "personas_actualizadas": self.personas_actualizadas,
            "inscripciones_creadas": self.inscripciones_creadas,
            "inscripciones_actualizadas": self.inscripciones_actualizadas,
            "fichas_medicas_actualizadas": self.fichas_medicas_actualizadas,
            "registros_financieros_cargados": self.registros_financieros_cargados,
            "asignaciones_grupos_cargadas": self.asignaciones_grupos_cargadas,
            "registros_transporte_cargados": self.registros_transporte_cargados,
            "errores": self.errores,
        }


def _norm_text(value: object) -> str:
    if value is None:
        return ""
    s = str(value).strip()
    decomposed = unicodedata.normalize("NFKD", s)
    ascii_only = "".join(
        ch for ch in decomposed if not unicodedata.combining(ch)
    )
    return re.sub(r"\s+", " ", ascii_only).lower().strip()


def _name_key(name: str) -> str:
    cleaned = _norm_text(name).replace(",", " ")
    return re.sub(r"\s+", " ", cleaned).strip()


def _name_token_key(name: str) -> Tuple[str, ...]:
    tokens = [t for t in _name_key(name).split(" ") if t]
    return tuple(sorted(tokens))


def _cell_str(row: Sequence[Any], idx: int) -> str:
    if idx < 0 or idx >= len(row) or row[idx] is None:
        return ""
    return str(row[idx]).strip()


def _parse_decimal(value: Any) -> Decimal:
    if value is None:
        return ZERO
    if isinstance(value, (int, float, Decimal)):
        try:
            return quantize_money(Decimal(str(value)))
        except InvalidOperation:
            return ZERO
    s = str(value).strip()
    if not s or s.startswith("#"):
        return ZERO
    s = s.replace("$", "").replace("ARS", "").replace(" ", "")
    # Handle Argentine thousand separator if both dot and comma exist
    if "." in s and "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return quantize_money(Decimal(s))
    except InvalidOperation:
        return ZERO


def _parse_date(value: Any) -> Optional[date]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    s = str(value).strip()
    if not s:
        return None
    # Strip time component if ISO timestamp
    date_part = s.split(" ")[0].split("T")[0]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%d-%m-%Y"):
        try:
            parsed = datetime.strptime(date_part, fmt).date()
            # Fix real-world typos like 4/21/0012 -> 2012-04-21
            if parsed.year < 100:
                fixed_year = (
                    2000 + parsed.year if parsed.year <= 30 else 1900 + parsed.year
                )
                return parsed.replace(year=fixed_year)
            return parsed
        except ValueError:
            continue
    return None


def _parse_sexo(value: Any) -> Sexo:
    norm = _norm_text(value)
    if norm in {"f", "femenino", "mujer"}:
        return Sexo.FEMENINO
    if norm in {"m", "masculino", "varon", "hombre"}:
        return Sexo.MASCULINO
    return Sexo.OTRO


def _parse_bool_si(value: Any, default: bool = False) -> bool:
    norm = _norm_text(value)
    if norm in {"si", "yes", "true", "1", "x"}:
        return True
    if norm in {"no", "false", "0"}:
        return False
    return default


def _parse_role_evento(value: Any) -> Tuple[RolEvento, bool]:
    """Return ``(RolEvento, is_cancelled_no_asiste)``."""
    norm = _norm_text(value)
    if "no asiste" in norm or "baja" in norm or "cancel" in norm:
        return RolEvento.ACAMPANTE, True
    if "profe" in norm or "lider" in norm:
        return RolEvento.PROFE, False
    if "cocin" in norm:
        return RolEvento.COCINA, False
    if "recrea" in norm:
        return RolEvento.RECREACION, False
    if "predic" in norm:
        return RolEvento.PREDICADOR, False
    if "nino" in norm or "niño" in norm or "chico" in norm:
        return RolEvento.NINO, False
    if "tesor" in norm:
        return RolEvento.TESORERO, False
    if "organiza" in norm:
        return RolEvento.ORGANIZADOR, False
    return RolEvento.ACAMPANTE, False


def _parse_blood_group(value: Any) -> Optional[GrupoSanguineo]:
    norm = _norm_text(value)
    if not norm:
        return None
    compact = (
        norm.replace("positivo", "+")
        .replace("negativo", "-")
        .replace("(", "")
        .replace(")", "")
        .replace(" ", "")
        .upper()
    )
    mapping = {
        "A+": GrupoSanguineo.A_POS,
        "A-": GrupoSanguineo.A_NEG,
        "B+": GrupoSanguineo.B_POS,
        "B-": GrupoSanguineo.B_NEG,
        "AB+": GrupoSanguineo.AB_POS,
        "AB-": GrupoSanguineo.AB_NEG,
        "O+": GrupoSanguineo.O_POS,
        "O-": GrupoSanguineo.O_NEG,
        "0+": GrupoSanguineo.O_POS,
        "0-": GrupoSanguineo.O_NEG,
    }
    if compact in mapping:
        return mapping[compact]
    return GrupoSanguineo.DESCONOCIDO


def _clean_medical_answer(value: Any) -> Optional[str]:
    if value is None:
        return None
    raw = str(value).strip()
    if not raw:
        return None
    norm = _norm_text(raw)
    if norm in _EXTRA_NEGATIVE_ANSWERS or not has_meaningful_text(raw):
        return None
    # Filter emoji-only or single punctuation responses
    if not any(ch.isalnum() for ch in raw):
        return None
    return raw


def _parse_dni_safe(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, float):
        if value != value:  # NaN
            return None
        raw = str(int(round(value)))
    else:
        raw = str(value).strip()
    if not raw:
        return None
    # Strip trailing ".0" / ".00" when openpyxl reads numeric cells as floats
    raw = re.sub(r"[.,]0+$", "", raw)
    if re.match(r"^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$", raw):
        try:
            raw = str(int(Decimal(raw.replace(",", ".")).to_integral_value()))
        except (InvalidOperation, ValueError):
            return None
    try:
        cleaned = DNI(raw).value
        if cleaned in _TEST_DNIS:
            return None
        return cleaned
    except Exception:
        return None


def _extract_tables_from_rows(
    all_rows: List[List[Any]],
) -> Dict[str, List[List[Any]]]:
    """Segment raw sheet/CSV rows into logical SAAC tables by header detection."""
    tables: Dict[str, List[List[Any]]] = {
        "seguro": [],
        "adolescentes": [],
        "colectivo": [],
        "equipos": [],
        "forms": [],
        "caja": [],
    }
    current_section: Optional[str] = None
    header_map: Dict[str, List[str]] = {}

    for raw_row in all_rows:
        row = [cell if cell is not None else "" for cell in raw_row]
        joined_norm = " | ".join(_norm_text(c) for c in row if _norm_text(c))
        if not joined_norm:
            continue

        # Detect section headers
        if (
            "marca temporal" in joined_norm
            and "obra social" in joined_norm
            and "grupo sanguineo" in joined_norm
        ):
            current_section = "forms"
            header_map["forms"] = [_norm_text(c) for c in row]
            tables["forms"].append(row)
            continue

        if (
            "numero de orden" in joined_norm
            and "dni" in joined_norm
            and ("¿ida?" in joined_norm or "ida?" in joined_norm)
            and ("¿vuelta?" in joined_norm or "vuelta?" in joined_norm)
        ):
            current_section = "colectivo"
            header_map["colectivo"] = [_norm_text(c) for c in row]
            tables["colectivo"].append(row)
            continue

        if (
            "numero de orden" in joined_norm
            and "dni" in joined_norm
            and "fecha de nacimiento" in joined_norm
            and "rol" in joined_norm
        ):
            current_section = "seguro"
            header_map["seguro"] = [_norm_text(c) for c in row]
            tables["seguro"].append(row)
            continue

        if (
            "nombre y apellido" in joined_norm
            and "entrego" in joined_norm
            and "descuentos por ventas" in joined_norm
        ):
            current_section = "adolescentes"
            header_map["adolescentes"] = [_norm_text(c) for c in row]
            tables["adolescentes"].append(row)
            continue

        if (
            "equipo 1" in joined_norm
            and "nombre" in joined_norm
            and "sexo" in joined_norm
        ):
            current_section = "equipos"
            header_map["equipos"] = [_norm_text(c) for c in row]
            tables["equipos"].append(row)
            continue

        if (
            "fecha" in joined_norm
            and "entrego" in joined_norm
            and "metodo" in joined_norm
            and "motivo" in joined_norm
        ):
            current_section = "caja"
            header_map["caja"] = [_norm_text(c) for c in row]
            tables["caja"].append(row)
            continue

        # Stop summary/chart sections cleanly
        if (
            "estado de pago" in joined_norm
            and "cantidad" in joined_norm
        ) or "resumen financiero" in joined_norm:
            current_section = None
            continue

        if current_section is not None:
            tables[current_section].append(row)

    return tables


def _read_uploaded_file_rows(
    file_bytes: bytes, filename: str
) -> List[List[Any]]:
    """Read rows from either an Excel (.xlsx) workbook or a UTF-8 CSV file."""
    lower_name = filename.lower()
    if lower_name.endswith(".xlsx") or lower_name.endswith(".xlsm"):
        try:
            from openpyxl import load_workbook
        except ImportError as exc:
            raise BusinessRuleViolationError(
                "La librería 'openpyxl' es requerida para importar archivos .xlsx."
            ) from exc

        wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
        combined_rows: List[List[Any]] = []
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            for row in ws.iter_rows(values_only=True):
                combined_rows.append(list(row))
            combined_rows.append([])  # Blank separator between sheets
        return combined_rows

    if lower_name.endswith(".csv") or lower_name.endswith(".txt"):
        text = file_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        return [list(row) for row in reader]

    raise BusinessRuleViolationError(
        "Formato de archivo no soportado. Subí un archivo .xlsx o .csv."
    )


def _find_col(headers: Sequence[str], *keywords: str) -> int:
    for idx, h in enumerate(headers):
        norm_h = _norm_text(h)
        if all(kw in norm_h for kw in keywords):
            return idx
    return -1


class ExcelImporterService:
    """Mass-ingestion & deduplication service for official SAAC Excel/CSV spreadsheets."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._event_repo = SQLAlchemyEventRepository(session)
        self._person_repo = SQLAlchemyPersonRepository(session)
        self._enrollment_repo = SQLAlchemyEnrollmentRepository(session)
        self._financial_repo = SQLAlchemyFinancialRepository(session)
        self._medical_repo = SQLAlchemyMedicalRecordRepository(session)
        self._subgroup_repo = SQLAlchemySubgroupRepository(session)
        self._logistics_repo = SQLAlchemyLogisticsRepository(session)

    async def import_file(
        self,
        *,
        file_bytes: bytes,
        filename: str,
        evento_id: Optional[int] = None,
        event_name_default: str = "Campa Ados 2026",
        event_year_default: int = 2026,
        costo_base_default: Decimal = Decimal("140000.00"),
        actor_user_id: Optional[int] = None,
        progress_callback: Optional[Any] = None,
    ) -> ImportReport:
        def _log(msg: str) -> None:
            if progress_callback is not None:
                progress_callback(msg)

        all_rows = _read_uploaded_file_rows(file_bytes, filename)
        tables = _extract_tables_from_rows(all_rows)
        _log("Conectado a BD y planilla leída. Resolviendo evento...")

        # Prevent Supabase default 8s statement_timeout during multi-sheet Excel ingestion
        bind = self._session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            await self._session.execute(text("SET LOCAL statement_timeout = '120s'"))

        # 1. Resolve or create target event
        event: Optional[EventEntity] = None
        if evento_id is not None:
            event = await self._event_repo.get_by_id(evento_id)
            if event is None:
                raise EntityNotFoundError(
                    f"No se encontró el evento destino con id={evento_id}."
                )
        if event is None:
            event = await self._event_repo.get_by_name_and_year(
                event_name_default, event_year_default
            )
        if event is None:
            event = await self._event_repo.get_latest_active()
        if event is None:
            event = await self._event_repo.create(
                EventEntity(
                    nombre=event_name_default,
                    anio=event_year_default,
                    costo_base=costo_base_default,
                    costo_profe=Decimal("70000.00"),
                    fecha_inicio=date(event_year_default, 2, 13),
                    fecha_fin=date(event_year_default, 2, 16),
                    activo=True,
                )
            )
        assert event.id is not None

        report = ImportReport(evento_id=event.id, evento_nombre=event.nombre)

        # In-memory lookup indexes for cross-sheet resolution
        person_by_dni: Dict[str, PersonEntity] = {}
        person_by_name: Dict[str, PersonEntity] = {}
        person_by_tokens: Dict[Tuple[str, ...], PersonEntity] = {}
        enrollment_by_person_id: Dict[int, EnrollmentEntity] = {}

        # Preload existing persons & event enrollments for fast deduplication
        existing_persons = await self._person_repo.list_persons(limit=2000)
        for p in existing_persons:
            person_by_dni[p.dni] = p
            person_by_name[_name_key(p.nombre_completo)] = p
            person_by_tokens[_name_token_key(p.nombre_completo)] = p

        existing_enrs, _ = await self._enrollment_repo.list_by_event(
            event.id, limit=2000
        )
        for enr in existing_enrs:
            enrollment_by_person_id[enr.persona_id] = enr

        def _index_person(person: PersonEntity) -> None:
            person_by_dni[person.dni] = person
            person_by_name[_name_key(person.nombre_completo)] = person
            person_by_tokens[_name_token_key(person.nombre_completo)] = person

        def _resolve_person_by_name(name: str) -> Optional[PersonEntity]:
            exact = person_by_name.get(_name_key(name))
            if exact is not None:
                return exact
            return person_by_tokens.get(_name_token_key(name))

        async def _upsert_person(
            *,
            dni: str,
            nombre: str,
            fecha_nac: date,
            sexo: Sexo,
            direccion: Optional[str] = None,
            tutor_nombre: Optional[str] = None,
            tutor_telefono: Optional[str] = None,
        ) -> PersonEntity:
            existing = person_by_dni.get(dni)
            if existing is not None:
                updated = await self._person_repo.update(
                    PersonEntity(
                        id=existing.id,
                        dni=dni,
                        nombre_completo=nombre.strip(),
                        fecha_nacimiento=fecha_nac,
                        sexo=sexo,
                        direccion=direccion or existing.direccion,
                        tutor_nombre=tutor_nombre or existing.tutor_nombre,
                        tutor_telefono=tutor_telefono or existing.tutor_telefono,
                    )
                )
                report.personas_actualizadas += 1
                _index_person(updated)
                return updated

            created = await self._person_repo.create(
                PersonEntity(
                    dni=dni,
                    nombre_completo=nombre.strip(),
                    fecha_nacimiento=fecha_nac,
                    sexo=sexo,
                    direccion=direccion,
                    tutor_nombre=tutor_nombre,
                    tutor_telefono=tutor_telefono,
                )
            )
            report.personas_creadas += 1
            _index_person(created)
            return created

        async def _ensure_enrollment(
            *,
            person: PersonEntity,
            rol_evento: RolEvento,
            is_cancelled: bool = False,
            tarifa_override: Optional[Decimal] = None,
        ) -> EnrollmentEntity:
            assert person.id is not None
            existing_enr = enrollment_by_person_id.get(person.id)

            tarifa = (
                tarifa_override
                if tarifa_override is not None
                else (
                    ZERO
                    if is_cancelled
                    else calculate_role_tariff(
                        rol_evento, event.costo_base, event.costo_profe
                    )
                )
            )

            if existing_enr is not None:
                assert existing_enr.id is not None
                if tarifa_override is not None and tarifa_override != existing_enr.tarifa_asignada:
                    (
                        p_tot,
                        s_tot,
                        o_tot,
                    ) = await self._financial_repo.get_inscription_totals(
                        existing_enr.id
                    )
                    new_status = classify_payment_status(
                        tarifa_override, p_tot, s_tot, o_tot
                    )
                    existing_enr = (
                        await self._enrollment_repo.update_tariff_override(
                            existing_enr.id,
                            tarifa_asignada=tarifa_override,
                            motivo="Tarifa sincronizada desde planilla Excel",
                            override_por_id=actor_user_id,
                            override_at=datetime.now(timezone.utc),
                            estado_pago=new_status,
                        )
                    )
                report.inscripciones_actualizadas += 1
                enrollment_by_person_id[person.id] = existing_enr
                return existing_enr

            initial_status = classify_payment_status(tarifa, ZERO, ZERO, ZERO)
            created_enr = await self._enrollment_repo.create(
                EnrollmentEntity(
                    evento_id=event.id,
                    persona_id=person.id,
                    rol_evento=rol_evento,
                    estado_inscripcion=(
                        EstadoInscripcion.CANCELADA
                        if is_cancelled
                        else EstadoInscripcion.PENDIENTE
                    ),
                    estado_pago=initial_status,
                    tarifa_asignada=tarifa,
                    tarifa_override_motivo=(
                        "Tarifa importada desde planilla oficial"
                        if tarifa_override is not None
                        else None
                    ),
                    tarifa_override_por_id=(
                        actor_user_id if tarifa_override is not None else None
                    ),
                    tarifa_override_at=(
                        datetime.now(timezone.utc)
                        if tarifa_override is not None
                        else None
                    ),
                )
            )
            report.inscripciones_creadas += 1
            enrollment_by_person_id[person.id] = created_enr
            return created_enr

        # ------------------------------------------------------------------
        # PASS 1: Planilla para el Seguro (Master DNI directory & Roles)
        # ------------------------------------------------------------------
        _log(f"[1/5] Importando Planilla del Seguro ({max(0, len(tables['seguro']) - 1)} filas)...")
        if len(tables["seguro"]) > 1:
            headers = tables["seguro"][0]
            col_nombre = _find_col(headers, "apellido", "nombre")
            col_dni = _find_col(headers, "dni")
            col_fnac = _find_col(headers, "fecha", "nacimiento")
            col_rol = _find_col(headers, "rol")
            col_sexo = _find_col(headers, "sexo")

            for row_idx, row in enumerate(tables["seguro"][1:], start=2):
                nombre = _cell_str(row, col_nombre)
                dni = _parse_dni_safe(_cell_str(row, col_dni))
                if not nombre or not dni:
                    continue
                fnac = _parse_date(row[col_fnac] if col_fnac >= 0 and col_fnac < len(row) else None)
                if fnac is None:
                    report.errores.append(
                        f"Seguro fila {row_idx} ({nombre}): fecha de nacimiento inválida."
                    )
                    continue
                sexo = _parse_sexo(_cell_str(row, col_sexo))
                rol_evento, is_cancelled = _parse_role_evento(
                    _cell_str(row, col_rol)
                )
                person = await _upsert_person(
                    dni=dni, nombre=nombre, fecha_nac=fnac, sexo=sexo
                )
                await _ensure_enrollment(
                    person=person,
                    rol_evento=rol_evento,
                    is_cancelled=is_cancelled,
                )

        # ------------------------------------------------------------------
        # PASS 2: Caja summary -> detect unassigned offerings pool
        # ------------------------------------------------------------------
        unassigned_offerings_from_sheet = ZERO
        for row in tables["caja"]:
            for idx, cell in enumerate(row):
                if "ofrendas sin asignar" in _norm_text(cell):
                    for offset in (1, 2, 3):
                        if idx + offset < len(row):
                            val = _parse_decimal(row[idx + offset])
                            if val > ZERO:
                                unassigned_offerings_from_sheet = val
                                break

        # ------------------------------------------------------------------
        # PASS 3: LISTA DE ADOLESCENTES (Tariffs, Payments, Sales, Offerings)
        # ------------------------------------------------------------------
        _log(f"[2/5] Importando Finanzas ({max(0, len(tables['adolescentes']) - 1)} filas)...")
        pending_financial_rows: List[
            Tuple[EnrollmentEntity, Decimal, Decimal, Decimal]
        ] = []
        total_offerings_needed = ZERO

        if len(tables["adolescentes"]) > 1:
            headers = tables["adolescentes"][0]
            col_nombre = _find_col(headers, "nombre", "apellido")
            col_fnac = _find_col(headers, "fecha", "nac")
            col_sexo = _find_col(headers, "sexo")
            col_entrego = _find_col(headers, "entrego")
            col_falta = _find_col(headers, "falta")
            col_ventas = _find_col(headers, "descuentos", "ventas")
            col_ofrendas = _find_col(headers, "descuentos", "ofrendas")
            col_profe = _find_col(headers, "profe")

            for row_idx, row in enumerate(tables["adolescentes"][1:], start=2):
                nombre = _cell_str(row, col_nombre)
                norm_nombre = _norm_text(nombre)
                if (
                    not nombre
                    or "chicos que vendieron" in norm_nombre
                    or "porcentaje" in norm_nombre
                    or "total" in norm_nombre
                ):
                    continue

                person = _resolve_person_by_name(nombre)
                if person is None:
                    # Fallback if imported standalone without Planilla Seguro
                    fnac = _parse_date(
                        row[col_fnac]
                        if col_fnac >= 0 and col_fnac < len(row)
                        else None
                    )
                    if fnac is None:
                        report.errores.append(
                            f"Lista Adolescentes fila {row_idx} ({nombre}): sin DNI coincidente ni fecha válida."
                        )
                        continue
                    # Skip creation without a real DNI to maintain DNI uniqueness invariant
                    report.errores.append(
                        f"Lista Adolescentes fila {row_idx} ({nombre}): no encontrado por DNI en Planilla del Seguro."
                    )
                    continue

                is_profe = _parse_bool_si(_cell_str(row, col_profe))
                entrego = max(ZERO, _parse_decimal(row[col_entrego] if col_entrego >= 0 and col_entrego < len(row) else 0))
                falta_raw = _parse_decimal(row[col_falta] if col_falta >= 0 and col_falta < len(row) else 0)
                ventas = max(ZERO, _parse_decimal(row[col_ventas] if col_ventas >= 0 and col_ventas < len(row) else 0))
                ofrendas = max(ZERO, _parse_decimal(row[col_ofrendas] if col_ofrendas >= 0 and col_ofrendas < len(row) else 0))

                # Real assigned tariff inferred accurately from spreadsheet accounting identity:
                # Tarifa = Entregó + Falta + Ventas + Ofrendas
                tarifa_inferida = max(
                    ZERO, quantize_money(entrego + falta_raw + ventas + ofrendas)
                )

                enrollment = await _ensure_enrollment(
                    person=person,
                    rol_evento=RolEvento.PROFE if is_profe else RolEvento.ACAMPANTE,
                    tarifa_override=tarifa_inferida,
                )
                if entrego > ZERO or ventas > ZERO or ofrendas > ZERO:
                    pending_financial_rows.append(
                        (enrollment, entrego, ventas, ofrendas)
                    )
                    total_offerings_needed = quantize_money(
                        total_offerings_needed + ofrendas
                    )

        # Ensure sufficient OfferingFund exists for imported offering subsidies + unassigned balance
        if total_offerings_needed > ZERO or unassigned_offerings_from_sheet > ZERO:
            (
                current_pozo,
                current_asignado,
            ) = await self._financial_repo.get_event_offering_pool_balances(
                event.id, lock_for_update=True
            )
            desired_pozo = quantize_money(
                total_offerings_needed + unassigned_offerings_from_sheet
            )
            if current_pozo < desired_pozo:
                deposit_needed = quantize_money(desired_pozo - current_pozo)
                await self._financial_repo.create_offering_fund(
                    OfferingFundEntity(
                        evento_id=event.id,
                        origen="Pozo de Ofrendas (Importación Planilla Oficial)",
                        monto_total=deposit_needed,
                        fecha_ingreso=date.today(),
                        registrado_por_id=actor_user_id,
                    )
                )

        # Impute payments, sales credits & offerings idempotently (skip if inscription already has movements)
        today = date.today()
        for enrollment, entrego, ventas, ofrendas in pending_financial_rows:
            assert enrollment.id is not None
            (
                existing_pay,
                existing_sales,
                existing_off,
            ) = await self._financial_repo.get_inscription_totals(enrollment.id)

            if entrego > ZERO and existing_pay == ZERO:
                await self._financial_repo.create_payment(
                    PaymentEntity(
                        inscripcion_id=enrollment.id,
                        evento_id=event.id,
                        monto=entrego,
                        metodo_pago=MetodoPago.TRANSFERENCIA,
                        fecha_pago=today,
                        comprobante="IMPORT-EXCEL",
                        observaciones="Importado desde columna Entregó",
                        registrado_por_id=actor_user_id,
                    )
                )
                report.registros_financieros_cargados += 1

            if ventas > ZERO and existing_sales == ZERO:
                ref_cost = (
                    enrollment.tarifa_asignada
                    if enrollment.tarifa_asignada > ZERO
                    else event.costo_base
                )
                pct = calculate_sales_credit_percentage(ventas, ref_cost)
                await self._financial_repo.create_sales_credit(
                    SalesCreditEntity(
                        inscripcion_id=enrollment.id,
                        evento_id=event.id,
                        actividad="Ventas Comunitarias (Pizzas/Locro)",
                        monto=ventas,
                        porcentaje_cubierto=pct,
                        fecha_acreditacion=today,
                        observaciones="Importado desde columna Descuentos por ventas",
                        registrado_por_id=actor_user_id,
                    )
                )
                report.registros_financieros_cargados += 1

            if ofrendas > ZERO and existing_off == ZERO:
                await self._financial_repo.create_offering_assignment(
                    OfferingAssignmentEntity(
                        evento_id=event.id,
                        inscripcion_id=enrollment.id,
                        monto=ofrendas,
                        motivo="Subsidio de ofrenda (Importación Excel)",
                        fecha_asignacion=today,
                        asignado_por_id=actor_user_id,
                    )
                )
                report.registros_financieros_cargados += 1

            # Sync exact ERS v1.0 payment status
            (
                p_tot,
                s_tot,
                o_tot,
            ) = await self._financial_repo.get_inscription_totals(enrollment.id)
            new_status = classify_payment_status(
                enrollment.tarifa_asignada, p_tot, s_tot, o_tot
            )
            await self._enrollment_repo.update_payment_status(
                enrollment.id, new_status
            )

        # ------------------------------------------------------------------
        # PASS 4: Logística de Colectivo (Ida / Vuelta)
        # ------------------------------------------------------------------
        _log(f"[3/5] Importando Colectivo ({max(0, len(tables['colectivo']) - 1)} filas)...")
        if len(tables["colectivo"]) > 1:
            headers = tables["colectivo"][0]
            col_nombre = _find_col(headers, "apellido", "nombre")
            col_dni = _find_col(headers, "dni")
            col_ida = _find_col(headers, "ida")
            col_vuelta = _find_col(headers, "vuelta")

            for row in tables["colectivo"][1:]:
                dni = _parse_dni_safe(_cell_str(row, col_dni))
                nombre = _cell_str(row, col_nombre)
                person = (
                    person_by_dni.get(dni) if dni else None
                ) or _resolve_person_by_name(nombre)
                if person is None or person.id is None:
                    continue
                enrollment = enrollment_by_person_id.get(person.id)
                if enrollment is None or enrollment.id is None:
                    continue

                viaja_ida = _parse_bool_si(_cell_str(row, col_ida), default=False)
                viaja_vuelta = _parse_bool_si(
                    _cell_str(row, col_vuelta), default=False
                )
                await self._logistics_repo.upsert_transport(
                    TransportLogisticsEntity(
                        inscripcion_id=enrollment.id,
                        evento_id=event.id,
                        viaja_ida=viaja_ida,
                        viaja_vuelta=viaja_vuelta,
                    )
                )
                report.registros_transporte_cargados += 1

        # ------------------------------------------------------------------
        # PASS 5: Equipos (Side-by-side Equipo 1 / Equipo 2 + Capitanes (C))
        # ------------------------------------------------------------------
        _log(f"[4/5] Importando Equipos y Capitanes...")
        if len(tables["equipos"]) > 1:
            headers = tables["equipos"][0]
            # Locate each "Equipo X" block horizontally
            default_palette = ["#EF4444", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"]
            team_blocks: List[Tuple[str, int, int, str]] = []
            for idx, h in enumerate(headers):
                h_str = str(h).strip()
                if "equipo" in _norm_text(h_str):
                    # Format: [cap_col=idx, name_col=idx+1, sex_col=idx+2]
                    color_hex = default_palette[len(team_blocks) % len(default_palette)]
                    team_blocks.append((h_str, idx, idx + 1, color_hex))

            for row in tables["equipos"][1:]:
                joined = _norm_text(" ".join(str(c) for c in row))
                if "total equipo" in joined:
                    continue
                for team_name, cap_col, name_col, color_hex in team_blocks:
                    member_name = _cell_str(row, name_col)
                    if not member_name:
                        continue
                    cap_marker = _norm_text(_cell_str(row, cap_col))
                    es_capitan = "(c)" in cap_marker or cap_marker == "c"
                    person = _resolve_person_by_name(member_name)
                    if person is None or person.id is None:
                        report.errores.append(
                            f"Equipos ({team_name}): no se encontró a '{member_name}' en el padrón."
                        )
                        continue
                    enrollment = enrollment_by_person_id.get(person.id)
                    if enrollment is None or enrollment.id is None:
                        continue

                    await self._subgroup_repo.upsert_assignment(
                        GroupAssignmentEntity(
                            evento_id=event.id,
                            inscripcion_id=enrollment.id,
                            tipo_grupo=TipoGrupo.EQUIPO_COMPETICION,
                            nombre_grupo=team_name,
                            color=color_hex,
                            es_capitan=es_capitan,
                        )
                    )
                    report.asignaciones_grupos_cargadas += 1

        # ------------------------------------------------------------------
        # PASS 6: Respuestas Google Forms / Fichas Médicas
        # ------------------------------------------------------------------
        _log(f"[5/5] Importando Fichas Médicas ({max(0, len(tables['forms']) - 1)} filas)...")
        if len(tables["forms"]) > 1:
            headers = tables["forms"][0]
            col_nombre = _find_col(headers, "nombre completo")
            col_fnac = _find_col(headers, "fecha de nacimiento")
            col_sexo = _find_col(headers, "sexo")
            col_domicilio = _find_col(headers, "domicilio")
            col_dni = _find_col(headers, "dni")
            col_imgs = _find_col(headers, "imagenes")
            col_os = _find_col(headers, "obra social")
            col_gs = _find_col(headers, "grupo sanguineo")
            col_alergias = _find_col(headers, "condicion medica")
            if col_alergias < 0:
                col_alergias = _find_col(headers, "alerg")
            col_alimentos = _find_col(headers, "alimento")
            col_tutor = _find_col(headers, "padre/madre/tutor")
            col_tel = _find_col(headers, "telefono")

            for row_idx, row in enumerate(tables["forms"][1:], start=2):
                dni = _parse_dni_safe(_cell_str(row, col_dni))
                if not dni:
                    continue

                nombre_raw = _cell_str(row, col_nombre)
                domicilio = _clean_medical_answer(_cell_str(row, col_domicilio))
                obra_social = _clean_medical_answer(_cell_str(row, col_os))
                grupo_sanguineo = _parse_blood_group(_cell_str(row, col_gs))
                condiciones = _clean_medical_answer(_cell_str(row, col_alergias))
                alimentos = _clean_medical_answer(_cell_str(row, col_alimentos))
                tutor_nombre = _clean_medical_answer(_cell_str(row, col_tutor))
                tutor_tel = sanitize_phone(
                    row[col_tel] if col_tel >= 0 and col_tel < len(row) else None
                )

                # Split DNI image URLs (dorso & reverso)
                imgs_raw = _cell_str(row, col_imgs)
                img_urls = [
                    u.strip()
                    for u in imgs_raw.split(",")
                    if u.strip().startswith("http")
                ]
                dni_dorso = img_urls[0] if len(img_urls) >= 1 else None
                dni_reverso = img_urls[1] if len(img_urls) >= 2 else None

                person = person_by_dni.get(dni)
                if person is None:
                    fnac = _parse_date(
                        row[col_fnac]
                        if col_fnac >= 0 and col_fnac < len(row)
                        else None
                    )
                    if not nombre_raw or fnac is None:
                        continue
                    person = await _upsert_person(
                        dni=dni,
                        nombre=nombre_raw,
                        fecha_nac=fnac,
                        sexo=_parse_sexo(_cell_str(row, col_sexo)),
                        direccion=domicilio,
                        tutor_nombre=tutor_nombre,
                        tutor_telefono=tutor_tel,
                    )
                else:
                    # Preserve clean master name from Planilla Seguro (avoids joke names like "Te faltó Agüera!"),
                    # while enriching address & tutor contact!
                    person = await self._person_repo.update(
                        PersonEntity(
                            id=person.id,
                            dni=person.dni,
                            nombre_completo=person.nombre_completo,
                            fecha_nacimiento=person.fecha_nacimiento,
                            sexo=person.sexo,
                            direccion=domicilio or person.direccion,
                            tutor_nombre=tutor_nombre or person.tutor_nombre,
                            tutor_telefono=tutor_tel or person.tutor_telefono,
                        )
                    )
                    _index_person(person)

                assert person.id is not None

                # Classify cardiac / asthmatic conditions cleanly
                cond_norm = _norm_text(condiciones) if condiciones else ""
                afecc_card = (
                    condiciones if "cardiac" in cond_norm else None
                )
                afecc_asma = (
                    condiciones if "asma" in cond_norm else None
                )

                saved_med = await self._medical_repo.upsert_for_persona(
                    MedicalRecordEntity(
                        persona_id=person.id,
                        obra_social=obra_social,
                        grupo_sanguineo=grupo_sanguineo,
                        alergias=condiciones,
                        afecciones_cardiacas=afecc_card,
                        afecciones_asmaticas=afecc_asma,
                        restricciones_alimentarias=alimentos,
                        menu_especial=(
                            "Sin TACC / Sin Harina de Trigo"
                            if alimentos
                            and (
                                "harina" in _norm_text(alimentos)
                                or "celia" in _norm_text(alimentos)
                                or "tacc" in _norm_text(alimentos)
                            )
                            else None
                        ),
                        tutor_nombre=tutor_nombre,
                        tutor_telefono_emergencia=tutor_tel,
                        dni_dorso_url=dni_dorso,
                        dni_reverso_url=dni_reverso,
                    )
                )
                report.fichas_medicas_actualizadas += 1

                # Sync Enrollment status to "Inscripción Completada"
                enrollment = enrollment_by_person_id.get(person.id)
                if enrollment is None:
                    enrollment = await _ensure_enrollment(
                        person=person, rol_evento=RolEvento.ACAMPANTE
                    )
                assert enrollment.id is not None
                await self._enrollment_repo.update_medical_sync_and_status(
                    enrollment.id,
                    estado_inscripcion=EstadoInscripcion.INSCRIPCION_COMPLETADA,
                    obra_social=saved_med.obra_social,
                    grupo_sanguineo=saved_med.grupo_sanguineo,
                    alergias_condiciones=saved_med.condiciones_consolidadas,
                    restriccion_alimentaria=saved_med.restricciones_alimentarias,
                )

        return report
