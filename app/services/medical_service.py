from __future__ import annotations

import unicodedata
from typing import Dict, List, Optional, Tuple

from app.core.exceptions import (
    BusinessRuleViolationError,
    EntityNotFoundError,
)
from app.domain.entities import (
    EnrollmentEntity,
    EventMedicalRecordEntity,
    KitchenParticipantEntity,
    KitchenSummaryEntity,
    MedicalRecordEntity,
    PersonEntity,
)
from app.domain.enums import EstadoInscripcion
from app.domain.financial_rules import (
    ZERO,
    calculate_role_tariff,
    classify_payment_status,
)
from app.domain.value_objects import DNI
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    MedicalRecordRepositoryInterface,
    PersonRepositoryInterface,
)
from app.schemas.medical import (
    GoogleFormsWebhookPayload,
    MedicalRecordUpdate,
)

_EMPTY_OR_NEGATIVE_ANSWERS = {
    "",
    "-",
    "no",
    "ninguna",
    "ninguno",
    "nada",
    "n/a",
    "na",
    "sin restricciones",
    "sin restriccion",
    "sin alergias",
    "no tiene",
    "no posee",
    "normal",
}


def _strip_accents_lower(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text)
    ascii_only = "".join(
        ch for ch in normalized if not unicodedata.combining(ch)
    )
    return ascii_only.strip().lower()


def has_meaningful_text(value: Optional[str]) -> bool:
    """Return True if a free-text form answer represents a real condition/restriction."""
    if value is None:
        return False
    return _strip_accents_lower(value) not in _EMPTY_OR_NEGATIVE_ANSWERS


def detect_dietary_categories(
    menu_especial: Optional[str],
    restricciones_alimentarias: Optional[str],
) -> List[str]:
    """Classify dietary requirements into Kitchen summary buckets."""
    combined = " ".join(
        part
        for part in (menu_especial, restricciones_alimentarias)
        if has_meaningful_text(part)
    )
    if not combined:
        return []

    text = _strip_accents_lower(combined)
    categories: List[str] = []

    if any(
        kw in text
        for kw in ("celia", "tacc", "gluten", "harina de trigo", "trigo")
    ):
        categories.append("Celiaquía / Sin TACC")
    if any(kw in text for kw in ("vegetari", "vegan", "sin carne")):
        categories.append("Vegetariano / Vegano")
    if any(kw in text for kw in ("lacto", "leche", "queso", "dairy")):
        categories.append("Sin Lácteos / Lactosa")
    if any(
        kw in text
        for kw in (
            "mayonesa",
            "huevo",
            "pollo",
            "mani",
            "frutos secos",
            "pescado",
            "marisco",
            "soja",
            "alergia",
        )
    ):
        categories.append("Alergia / Intolerancia Alimentaria Específica")

    if not categories:
        categories.append("Otro Menú Especial / Restricción")

    return categories


class MedicalService:
    """Use cases for Medical Records, Kitchen Reports, and Google Forms Ingestion (CU-01)."""

    def __init__(
        self,
        medical_repository: MedicalRecordRepositoryInterface,
        enrollment_repository: EnrollmentRepositoryInterface,
        person_repository: PersonRepositoryInterface,
        event_repository: EventRepositoryInterface,
    ) -> None:
        self._medical_repo = medical_repository
        self._enrollment_repo = enrollment_repository
        self._person_repo = person_repository
        self._event_repo = event_repository

    async def list_event_medical_records(
        self, event_id: int
    ) -> List[EventMedicalRecordEntity]:
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        rows = (
            await self._medical_repo.list_event_enrollments_with_medical_records(
                event_id
            )
        )
        items: List[EventMedicalRecordEntity] = []
        for enrollment, medical_record in rows:
            assert enrollment.id is not None
            assert enrollment.persona is not None
            person = enrollment.persona
            items.append(
                EventMedicalRecordEntity(
                    inscripcion_id=enrollment.id,
                    evento_id=enrollment.evento_id,
                    persona_id=enrollment.persona_id,
                    dni=person.dni,
                    nombre_completo=person.nombre_completo,
                    fecha_nacimiento=person.fecha_nacimiento,
                    edad=person.age_on(),
                    sexo=person.sexo,
                    rol_evento=enrollment.rol_evento,
                    estado_inscripcion=enrollment.estado_inscripcion,
                    ficha_medica=medical_record,
                )
            )
        return items

    async def get_kitchen_summary(self, event_id: int) -> KitchenSummaryEntity:
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        assert event.id is not None

        rows = (
            await self._medical_repo.list_event_enrollments_with_medical_records(
                event.id
            )
        )

        participantes: List[KitchenParticipantEntity] = []
        resumen_por_categoria: Dict[str, int] = {}

        for enrollment, medical_record in rows:
            assert enrollment.id is not None
            assert enrollment.persona is not None
            person = enrollment.persona

            menu_especial = (
                medical_record.menu_especial
                if medical_record is not None
                else None
            )
            restricciones = (
                medical_record.restricciones_alimentarias
                if medical_record is not None
                and has_meaningful_text(
                    medical_record.restricciones_alimentarias
                )
                else enrollment.restriccion_alimentaria
            )
            alergias = (
                medical_record.alergias
                if medical_record is not None
                else enrollment.alergias_condiciones
            )

            requires_kitchen_attention = has_meaningful_text(
                menu_especial
            ) or has_meaningful_text(restricciones)
            if not requires_kitchen_attention:
                continue

            categories = detect_dietary_categories(menu_especial, restricciones)
            for category in categories:
                resumen_por_categoria[category] = (
                    resumen_por_categoria.get(category, 0) + 1
                )

            tutor_nombre = (
                medical_record.tutor_nombre
                if medical_record is not None and medical_record.tutor_nombre
                else person.tutor_nombre
            )
            tutor_telefono = (
                medical_record.tutor_telefono_emergencia
                if medical_record is not None
                and medical_record.tutor_telefono_emergencia
                else person.tutor_telefono
            )

            participantes.append(
                KitchenParticipantEntity(
                    inscripcion_id=enrollment.id,
                    persona_id=enrollment.persona_id,
                    dni=person.dni,
                    nombre_completo=person.nombre_completo,
                    edad=person.age_on(),
                    rol_evento=enrollment.rol_evento,
                    menu_especial=(
                        menu_especial
                        if has_meaningful_text(menu_especial)
                        else None
                    ),
                    restricciones_alimentarias=(
                        restricciones
                        if has_meaningful_text(restricciones)
                        else None
                    ),
                    alergias=alergias if has_meaningful_text(alergias) else None,
                    tutor_nombre=tutor_nombre,
                    tutor_telefono_emergencia=tutor_telefono,
                )
            )

        return KitchenSummaryEntity(
            evento_id=event.id,
            evento_nombre=event.nombre,
            total_inscriptos=len(rows),
            total_con_restricciones_o_menu_especial=len(participantes),
            resumen_por_categoria=resumen_por_categoria,
            participantes=participantes,
        )

    async def upsert_inscription_medical_record(
        self,
        inscription_id: int,
        data: MedicalRecordUpdate,
    ) -> MedicalRecordEntity:
        enrollment = await self._enrollment_repo.get_by_id(inscription_id)
        if enrollment is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={inscription_id}."
            )
        assert enrollment.id is not None

        record_entity = MedicalRecordEntity(
            persona_id=enrollment.persona_id,
            obra_social=data.obra_social,
            numero_afiliado=data.numero_afiliado,
            grupo_sanguineo=data.grupo_sanguineo,
            alergias=data.alergias,
            afecciones_cardiacas=data.afecciones_cardiacas,
            afecciones_asmaticas=data.afecciones_asmaticas,
            condiciones_aire_libre=data.condiciones_aire_libre,
            restricciones_alimentarias=data.restricciones_alimentarias,
            menu_especial=data.menu_especial,
            tutor_nombre=data.tutor_nombre,
            tutor_telefono_emergencia=data.tutor_telefono_emergencia,
            dni_dorso_url=data.dni_dorso_url,
            dni_reverso_url=data.dni_reverso_url,
            observaciones_medicas=data.observaciones_medicas,
        )
        saved_record = await self._medical_repo.upsert_for_persona(
            record_entity
        )

        # Keep Person tutor fields and Enrollment summary fields in sync
        if enrollment.persona is not None and (
            data.tutor_nombre is not None
            or data.tutor_telefono_emergencia is not None
        ):
            updated_person = PersonEntity(
                id=enrollment.persona.id,
                dni=enrollment.persona.dni,
                nombre_completo=enrollment.persona.nombre_completo,
                fecha_nacimiento=enrollment.persona.fecha_nacimiento,
                sexo=enrollment.persona.sexo,
                direccion=enrollment.persona.direccion,
                tutor_nombre=(
                    data.tutor_nombre
                    if data.tutor_nombre is not None
                    else enrollment.persona.tutor_nombre
                ),
                tutor_telefono=(
                    data.tutor_telefono_emergencia
                    if data.tutor_telefono_emergencia is not None
                    else enrollment.persona.tutor_telefono
                ),
            )
            await self._person_repo.update(updated_person)

        dietary_summary = " - ".join(
            part
            for part in (
                saved_record.menu_especial,
                saved_record.restricciones_alimentarias,
            )
            if has_meaningful_text(part)
        )
        await self._enrollment_repo.update_medical_sync_and_status(
            enrollment.id,
            obra_social=saved_record.obra_social,
            grupo_sanguineo=saved_record.grupo_sanguineo,
            alergias_condiciones=saved_record.condiciones_consolidadas,
            restriccion_alimentaria=dietary_summary or None,
        )
        return saved_record

    async def ingest_google_forms_webhook(
        self, payload: GoogleFormsWebhookPayload
    ) -> Tuple[PersonEntity, MedicalRecordEntity, EnrollmentEntity]:
        """CU-01: Deduplicate Person by clean DNI, upsert MedicalRecord & Enrollment."""
        normalized_dni = DNI(payload.dni).value

        # 1. Resolve active target event
        if payload.evento_id is not None:
            event = await self._event_repo.get_by_id(payload.evento_id)
            if event is None:
                raise EntityNotFoundError(
                    f"No se encontró el evento con id={payload.evento_id}."
                )
            if not event.activo:
                raise BusinessRuleViolationError(
                    f"El evento '{event.nombre}' ({event.anio}) no está activo."
                )
        else:
            event = await self._event_repo.get_latest_active()
            if event is None:
                raise EntityNotFoundError(
                    "No existe ningún evento activo en el sistema para procesar la inscripción."
                )
        assert event.id is not None

        # 2. Deduplicate and upsert Person by normalized DNI
        existing_person = await self._person_repo.get_by_dni(normalized_dni)
        if existing_person is not None:
            person_to_update = PersonEntity(
                id=existing_person.id,
                dni=normalized_dni,
                nombre_completo=payload.nombre_completo.strip(),
                fecha_nacimiento=payload.fecha_nacimiento,
                sexo=payload.sexo,
                direccion=(
                    payload.direccion
                    if payload.direccion is not None
                    else existing_person.direccion
                ),
                tutor_nombre=(
                    payload.tutor_nombre
                    if payload.tutor_nombre is not None
                    else existing_person.tutor_nombre
                ),
                tutor_telefono=(
                    payload.tutor_telefono_emergencia
                    if payload.tutor_telefono_emergencia is not None
                    else existing_person.tutor_telefono
                ),
            )
            person = await self._person_repo.update(person_to_update)
        else:
            person = await self._person_repo.create(
                PersonEntity(
                    dni=normalized_dni,
                    nombre_completo=payload.nombre_completo.strip(),
                    fecha_nacimiento=payload.fecha_nacimiento,
                    sexo=payload.sexo,
                    direccion=payload.direccion,
                    tutor_nombre=payload.tutor_nombre,
                    tutor_telefono=payload.tutor_telefono_emergencia,
                )
            )
        assert person.id is not None

        # 3. Upsert MedicalRecord linked 1-to-1 with Person
        medical_record = await self._medical_repo.upsert_for_persona(
            MedicalRecordEntity(
                persona_id=person.id,
                obra_social=payload.obra_social,
                numero_afiliado=payload.numero_afiliado,
                grupo_sanguineo=payload.grupo_sanguineo,
                alergias=payload.alergias,
                afecciones_cardiacas=payload.afecciones_cardiacas,
                afecciones_asmaticas=payload.afecciones_asmaticas,
                condiciones_aire_libre=payload.condiciones_aire_libre,
                restricciones_alimentarias=payload.restricciones_alimentarias,
                menu_especial=payload.menu_especial,
                tutor_nombre=payload.tutor_nombre,
                tutor_telefono_emergencia=payload.tutor_telefono_emergencia,
                dni_dorso_url=payload.dni_dorso_url,
                dni_reverso_url=payload.dni_reverso_url,
                observaciones_medicas=payload.observaciones_medicas,
            )
        )

        dietary_summary = " - ".join(
            part
            for part in (
                medical_record.menu_especial,
                medical_record.restricciones_alimentarias,
            )
            if has_meaningful_text(part)
        )

        # 4. Upsert Enrollment for the active event with status "Inscripción Completada"
        existing_enrollment = (
            await self._enrollment_repo.get_by_event_and_person(
                evento_id=event.id,
                persona_id=person.id,
            )
        )
        if existing_enrollment is not None:
            assert existing_enrollment.id is not None
            enrollment = (
                await self._enrollment_repo.update_medical_sync_and_status(
                    existing_enrollment.id,
                    estado_inscripcion=EstadoInscripcion.INSCRIPCION_COMPLETADA,
                    va_colectivo_ida=payload.va_colectivo_ida,
                    va_colectivo_vuelta=payload.va_colectivo_vuelta,
                    obra_social=medical_record.obra_social,
                    grupo_sanguineo=medical_record.grupo_sanguineo,
                    alergias_condiciones=medical_record.condiciones_consolidadas,
                    restriccion_alimentaria=dietary_summary or None,
                )
            )
        else:
            tarifa_asignada = calculate_role_tariff(
                rol_evento=payload.rol_evento,
                costo_base=event.costo_base,
                costo_profe=event.costo_profe,
            )
            initial_payment_status = classify_payment_status(
                tarifa_asignada=tarifa_asignada,
                pagos_directos=ZERO,
                credito_ventas=ZERO,
                subsidio_ofrendas=ZERO,
            )
            enrollment = await self._enrollment_repo.create(
                EnrollmentEntity(
                    evento_id=event.id,
                    persona_id=person.id,
                    rol_evento=payload.rol_evento,
                    estado_inscripcion=EstadoInscripcion.INSCRIPCION_COMPLETADA,
                    estado_pago=initial_payment_status,
                    tarifa_asignada=tarifa_asignada,
                    va_colectivo_ida=payload.va_colectivo_ida,
                    va_colectivo_vuelta=payload.va_colectivo_vuelta,
                    obra_social=medical_record.obra_social,
                    grupo_sanguineo=medical_record.grupo_sanguineo,
                    alergias_condiciones=medical_record.condiciones_consolidadas,
                    restriccion_alimentaria=dietary_summary or None,
                )
            )

        return person, medical_record, enrollment
