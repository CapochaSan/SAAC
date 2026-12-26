from __future__ import annotations

from typing import List, Optional

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EntityNotFoundError
from app.domain.entities import PersonEntity
from app.repositories.interfaces import PersonRepositoryInterface
from app.repositories.sqlalchemy.mappers import person_model_to_entity
from app.repositories.sqlalchemy.models import PersonModel


class SQLAlchemyPersonRepository(PersonRepositoryInterface):
    """Async SQLAlchemy implementation of PersonRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, person: PersonEntity) -> PersonEntity:
        model = PersonModel(
            dni=person.dni,
            nombre_completo=person.nombre_completo,
            apellido=person.apellido,
            nombre=person.nombre,
            fecha_nacimiento=person.fecha_nacimiento,
            sexo=person.sexo.value,
            direccion=person.direccion,
            tutor_nombre=person.tutor_nombre,
            tutor_telefono=person.tutor_telefono,
            telefono_personal=person.telefono_personal,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return person_model_to_entity(model)

    async def update(self, person: PersonEntity) -> PersonEntity:
        assert person.id is not None
        stmt = select(PersonModel).where(PersonModel.id == person.id)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró la persona con id={person.id}."
            )

        model.dni = person.dni
        model.nombre_completo = person.nombre_completo
        model.apellido = person.apellido
        model.nombre = person.nombre
        model.fecha_nacimiento = person.fecha_nacimiento
        model.sexo = person.sexo.value
        if person.direccion is not None:
            model.direccion = person.direccion
        if person.tutor_nombre is not None:
            model.tutor_nombre = person.tutor_nombre
        if person.tutor_telefono is not None:
            model.tutor_telefono = person.tutor_telefono
        if person.telefono_personal is not None:
            model.telefono_personal = person.telefono_personal

        await self._session.flush()
        await self._session.refresh(model)
        return person_model_to_entity(model)

    async def get_by_id(self, person_id: int) -> Optional[PersonEntity]:
        stmt = select(PersonModel).where(PersonModel.id == person_id)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return person_model_to_entity(model) if model else None

    async def get_by_dni(self, dni: str) -> Optional[PersonEntity]:
        stmt = select(PersonModel).where(PersonModel.dni == dni)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return person_model_to_entity(model) if model else None

    async def list_persons(
        self,
        *,
        search: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[PersonEntity]:
        stmt = select(PersonModel)

        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    PersonModel.nombre_completo.ilike(pattern),
                    PersonModel.apellido.ilike(pattern),
                    PersonModel.nombre.ilike(pattern),
                    PersonModel.dni.ilike(pattern),
                )
            )

        stmt = (
            stmt.order_by(PersonModel.nombre_completo.asc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(stmt)
        return [person_model_to_entity(model) for model in result.scalars().all()]
