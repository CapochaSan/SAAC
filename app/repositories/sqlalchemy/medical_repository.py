from __future__ import annotations

from typing import List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.domain.entities import EnrollmentEntity, MedicalRecordEntity
from app.models.medical import MedicalRecordModel
from app.repositories.interfaces import MedicalRecordRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    enrollment_model_to_entity,
    medical_record_model_to_entity,
)
from app.repositories.sqlalchemy.models import EnrollmentModel, PersonModel


class SQLAlchemyMedicalRecordRepository(MedicalRecordRepositoryInterface):
    """Async SQLAlchemy implementation of MedicalRecordRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_persona_id(
        self, persona_id: int
    ) -> Optional[MedicalRecordEntity]:
        stmt = select(MedicalRecordModel).where(
            MedicalRecordModel.persona_id == persona_id
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return medical_record_model_to_entity(model) if model else None

    async def upsert_for_persona(
        self, record: MedicalRecordEntity
    ) -> MedicalRecordEntity:
        stmt = select(MedicalRecordModel).where(
            MedicalRecordModel.persona_id == record.persona_id
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()

        grupo_val = (
            record.grupo_sanguineo.value
            if record.grupo_sanguineo is not None
            else None
        )

        if model is None:
            model = MedicalRecordModel(
                persona_id=record.persona_id,
                obra_social=record.obra_social,
                numero_afiliado=record.numero_afiliado,
                grupo_sanguineo=grupo_val,
                alergias=record.alergias,
                afecciones_cardiacas=record.afecciones_cardiacas,
                afecciones_asmaticas=record.afecciones_asmaticas,
                condiciones_aire_libre=record.condiciones_aire_libre,
                restricciones_alimentarias=record.restricciones_alimentarias,
                menu_especial=record.menu_especial,
                tutor_nombre=record.tutor_nombre,
                tutor_telefono_emergencia=record.tutor_telefono_emergencia,
                dni_dorso_url=record.dni_dorso_url,
                dni_reverso_url=record.dni_reverso_url,
                observaciones_medicas=record.observaciones_medicas,
            )
            self._session.add(model)
        else:
            model.obra_social = record.obra_social
            model.numero_afiliado = record.numero_afiliado
            model.grupo_sanguineo = grupo_val
            model.alergias = record.alergias
            model.afecciones_cardiacas = record.afecciones_cardiacas
            model.afecciones_asmaticas = record.afecciones_asmaticas
            model.condiciones_aire_libre = record.condiciones_aire_libre
            model.restricciones_alimentarias = record.restricciones_alimentarias
            model.menu_especial = record.menu_especial
            model.tutor_nombre = record.tutor_nombre
            model.tutor_telefono_emergencia = record.tutor_telefono_emergencia
            model.dni_dorso_url = record.dni_dorso_url
            model.dni_reverso_url = record.dni_reverso_url
            model.observaciones_medicas = record.observaciones_medicas

        await self._session.flush()
        await self._session.refresh(model)
        return medical_record_model_to_entity(model)

    async def list_event_enrollments_with_medical_records(
        self, evento_id: int
    ) -> List[Tuple[EnrollmentEntity, Optional[MedicalRecordEntity]]]:
        stmt = (
            select(EnrollmentModel)
            .join(PersonModel, EnrollmentModel.persona_id == PersonModel.id)
            .options(
                selectinload(EnrollmentModel.persona).selectinload(
                    PersonModel.ficha_medica
                )
            )
            .where(EnrollmentModel.evento_id == evento_id)
            .order_by(PersonModel.nombre_completo.asc(), EnrollmentModel.id.asc())
        )
        result = await self._session.execute(stmt)
        rows: List[Tuple[EnrollmentEntity, Optional[MedicalRecordEntity]]] = []
        for enrollment_model in result.scalars().all():
            enrollment_entity = enrollment_model_to_entity(
                enrollment_model, include_persona=True
            )
            medical_model = (
                enrollment_model.persona.ficha_medica
                if enrollment_model.persona is not None
                else None
            )
            medical_entity = (
                medical_record_model_to_entity(medical_model)
                if medical_model is not None
                else None
            )
            rows.append((enrollment_entity, medical_entity))
        return rows
