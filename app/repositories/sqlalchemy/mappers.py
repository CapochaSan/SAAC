from __future__ import annotations

from decimal import Decimal
from typing import Optional

from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    PersonEntity,
    RoleEntity,
    UserEntity,
)
from app.domain.enums import EstadoPago, GrupoSanguineo, RolEvento, RoleName, Sexo
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    PersonModel,
    RoleModel,
    UserModel,
)


def role_model_to_entity(model: RoleModel) -> RoleEntity:
    return RoleEntity(
        id=model.id,
        nombre=RoleName(model.nombre),
        descripcion=model.descripcion,
    )


def user_model_to_entity(model: UserModel) -> UserEntity:
    return UserEntity(
        id=model.id,
        username=model.username,
        email=model.email,
        nombre_completo=model.nombre_completo,
        hashed_password=model.hashed_password,
        activo=model.activo,
        roles=[role_model_to_entity(role) for role in model.roles],
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def event_model_to_entity(model: EventModel) -> EventEntity:
    return EventEntity(
        id=model.id,
        nombre=model.nombre,
        anio=model.anio,
        costo_base=Decimal(model.costo_base),
        fecha_inicio=model.fecha_inicio,
        fecha_fin=model.fecha_fin,
        activo=model.activo,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def person_model_to_entity(model: PersonModel) -> PersonEntity:
    return PersonEntity(
        id=model.id,
        dni=model.dni,
        nombre_completo=model.nombre_completo,
        fecha_nacimiento=model.fecha_nacimiento,
        sexo=Sexo(model.sexo),
        direccion=model.direccion,
        tutor_nombre=model.tutor_nombre,
        tutor_telefono=model.tutor_telefono,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def enrollment_model_to_entity(
    model: EnrollmentModel, include_persona: bool = True
) -> EnrollmentEntity:
    persona_entity: Optional[PersonEntity] = None
    if include_persona and model.persona is not None:
        persona_entity = person_model_to_entity(model.persona)

    return EnrollmentEntity(
        id=model.id,
        evento_id=model.evento_id,
        persona_id=model.persona_id,
        rol_evento=RolEvento(model.rol_evento),
        estado_pago=EstadoPago(model.estado_pago),
        va_colectivo_ida=model.va_colectivo_ida,
        va_colectivo_vuelta=model.va_colectivo_vuelta,
        obra_social=model.obra_social,
        grupo_sanguineo=(
            GrupoSanguineo(model.grupo_sanguineo)
            if model.grupo_sanguineo is not None
            else None
        ),
        alergias_condiciones=model.alergias_condiciones,
        restriccion_alimentaria=model.restriccion_alimentaria,
        created_at=model.created_at,
        updated_at=model.updated_at,
        persona=persona_entity,
    )
