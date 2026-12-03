from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.api.dependencies import get_current_user, get_person_service, require_roles
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.schemas.person import PersonCreate, PersonResponse
from app.services.person_service import PersonService

router = APIRouter(prefix="/persons", tags=["Personas"])


@router.post(
    "/",
    response_model=PersonResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una nueva persona (Admin, Tesorero o Profe)",
)
async def create_person(
    payload: PersonCreate,
    person_service: PersonService = Depends(get_person_service),
    _: UserEntity = Depends(
        require_roles(RoleName.ADMIN, RoleName.TESORERO, RoleName.PROFE)
    ),
) -> PersonResponse:
    created = await person_service.create_person(payload)
    return PersonResponse.model_validate(created)


@router.get(
    "/",
    response_model=List[PersonResponse],
    summary="Listar personas registradas con búsqueda por nombre o DNI",
)
async def list_persons(
    search: Optional[str] = Query(
        default=None,
        min_length=1,
        max_length=100,
        description="Buscar por nombre completo o DNI.",
    ),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    person_service: PersonService = Depends(get_person_service),
    _: UserEntity = Depends(get_current_user),
) -> List[PersonResponse]:
    persons = await person_service.list_persons(
        search=search,
        skip=skip,
        limit=limit,
    )
    return [PersonResponse.model_validate(person) for person in persons]


@router.get(
    "/{person_id}",
    response_model=PersonResponse,
    summary="Obtener datos de una persona por ID",
)
async def get_person(
    person_id: int,
    person_service: PersonService = Depends(get_person_service),
    _: UserEntity = Depends(get_current_user),
) -> PersonResponse:
    person = await person_service.get_person_by_id(person_id)
    return PersonResponse.model_validate(person)
