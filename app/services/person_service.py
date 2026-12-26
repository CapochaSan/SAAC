from __future__ import annotations

from typing import List, Optional

from app.core.exceptions import EntityAlreadyExistsError, EntityNotFoundError
from app.domain.entities import PersonEntity
from app.domain.value_objects import DNI
from app.repositories.interfaces import PersonRepositoryInterface
from app.schemas.person import PersonCreate


class PersonService:
    """Use cases for Person registry management."""

    def __init__(self, person_repository: PersonRepositoryInterface) -> None:
        self._person_repo = person_repository

    async def create_person(self, data: PersonCreate) -> PersonEntity:
        normalized_dni = DNI(data.dni).value
        existing = await self._person_repo.get_by_dni(normalized_dni)
        if existing is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe una persona registrada con el DNI '{normalized_dni}'."
            )

        entity = PersonEntity(
            dni=normalized_dni,
            nombre_completo=(data.nombre_completo or "").strip(),
            apellido=data.apellido,
            nombre=data.nombre,
            fecha_nacimiento=data.fecha_nacimiento,
            sexo=data.sexo,
            direccion=data.direccion.strip() if data.direccion else None,
            tutor_nombre=data.tutor_nombre.strip() if data.tutor_nombre else None,
            tutor_telefono=(
                data.tutor_telefono.strip() if data.tutor_telefono else None
            ),
            telefono_personal=(
                data.telefono_personal.strip() if data.telefono_personal else None
            ),
        )
        return await self._person_repo.create(entity)

    async def get_person_by_id(self, person_id: int) -> PersonEntity:
        person = await self._person_repo.get_by_id(person_id)
        if person is None:
            raise EntityNotFoundError(
                f"No se encontró la persona con id={person_id}."
            )
        return person

    async def list_persons(
        self,
        *,
        search: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[PersonEntity]:
        return await self._person_repo.list_persons(
            search=search,
            skip=skip,
            limit=limit,
        )
