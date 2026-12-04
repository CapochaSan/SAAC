from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.core.exceptions import (
    AuthorizationError,
    BusinessRuleViolationError,
    EntityAlreadyExistsError,
    EntityNotFoundError,
)
from app.domain.entities import EventEntity, UserEntity
from app.domain.enums import EventStatus, RoleName
from app.repositories.interfaces import (
    EventRepositoryInterface,
    UserRepositoryInterface,
)
from app.schemas.event import EventCreate, EventInvitationCreate, EventUpdate


class EventService:
    """Use cases for multi-camp Event management and per-event collaborator RBAC."""

    def __init__(
        self,
        event_repository: EventRepositoryInterface,
        user_repository: Optional[UserRepositoryInterface] = None,
    ) -> None:
        self._event_repo = event_repository
        self._user_repo = user_repository

    async def create_event(
        self,
        data: EventCreate,
        creator: Optional[UserEntity] = None,
    ) -> EventEntity:
        nombre = data.nombre.strip()
        anio = data.anio if data.anio is not None else data.fecha_inicio.year
        existing = await self._event_repo.get_by_name_and_year(nombre, anio)
        if existing is not None:
            raise EntityAlreadyExistsError(
                f"Ya existe un evento llamado '{nombre}' para el año {anio}."
            )

        entity = EventEntity(
            nombre=nombre,
            anio=anio,
            costo_base=data.costo_base,
            costo_profe=data.costo_profe,
            ubicacion=data.ubicacion.strip() if data.ubicacion else None,
            creado_por_id=creator.id if creator and creator.id else None,
            mi_rol=RoleName.ADMIN if creator else None,
            fecha_inicio=data.fecha_inicio,
            fecha_fin=data.fecha_fin,
            activo=data.activo,
        )
        created = await self._event_repo.create(entity)
        if creator is not None and creator.id is not None and created.id is not None:
            await self._event_repo.assign_user_event_role(
                user_id=creator.id,
                evento_id=created.id,
                rol=RoleName.ADMIN,
                es_creador=True,
                invitado_por_id=creator.id,
            )
            created.mi_rol = RoleName.ADMIN
        return created

    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        return await self._event_repo.list_events(
            anio=anio,
            activo=activo,
            skip=skip,
            limit=limit,
        )

    async def list_events_for_user(
        self,
        user: UserEntity,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        status: Optional[EventStatus] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        assert user.id is not None
        is_super_admin = user.has_role(RoleName.ADMIN)
        return await self._event_repo.list_events_for_user(
            user_id=user.id,
            is_super_admin=is_super_admin,
            anio=anio,
            activo=activo,
            status=status,
            skip=skip,
            limit=limit,
        )

    async def get_event_by_id(self, event_id: int) -> EventEntity:
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        return event

    async def get_event_for_user(
        self, event_id: int, user: UserEntity
    ) -> EventEntity:
        event = await self.get_event_by_id(event_id)
        if user.has_role(RoleName.ADMIN):
            event.mi_rol = RoleName.ADMIN
            return event
        assert user.id is not None
        if event.creado_por_id == user.id:
            event.mi_rol = RoleName.ADMIN
            return event
        membership = await self._event_repo.get_user_event_role(event_id, user.id)
        if membership is None:
            raise AuthorizationError(
                "No tenés permiso para acceder a este campamento."
            )
        event.mi_rol = membership["rol"]
        return event

    async def assert_can_manage_event(
        self, event_id: int, actor: UserEntity
    ) -> EventEntity:
        """Verify actor is global Admin, event creator, or event-level Admin."""
        return await self._assert_can_manage_collaborators(event_id, actor)

    async def _assert_can_manage_collaborators(
        self, event_id: int, actor: UserEntity
    ) -> EventEntity:
        event = await self.get_event_by_id(event_id)
        if actor.has_role(RoleName.ADMIN):
            return event
        assert actor.id is not None
        if event.creado_por_id == actor.id:
            return event
        membership = await self._event_repo.get_user_event_role(event_id, actor.id)
        if membership is not None and (
            membership.get("es_creador")
            or membership.get("rol") == RoleName.ADMIN
        ):
            return event
        raise AuthorizationError(
            "Solo el creador o un administrador del campamento puede gestionar colaboradores."
        )

    async def invite_collaborator(
        self,
        event_id: int,
        data: EventInvitationCreate,
        actor: UserEntity,
    ) -> Dict[str, Any]:
        await self._assert_can_manage_collaborators(event_id, actor)
        normalized_email = str(data.email).strip().lower()
        now = datetime.now(timezone.utc)

        existing_user = (
            await self._user_repo.get_by_email(normalized_email)
            if self._user_repo is not None
            else None
        )

        if existing_user is not None and existing_user.id is not None:
            await self._event_repo.assign_user_event_role(
                user_id=existing_user.id,
                evento_id=event_id,
                rol=data.rol,
                es_creador=False,
                invitado_por_id=actor.id,
            )
            return await self._event_repo.upsert_invitation(
                evento_id=event_id,
                email=normalized_email,
                rol=data.rol,
                estado="ACCEPTED",
                invitado_por_id=actor.id,
                accepted_at=now,
            )

        return await self._event_repo.upsert_invitation(
            evento_id=event_id,
            email=normalized_email,
            rol=data.rol,
            estado="PENDING",
            invitado_por_id=actor.id,
            accepted_at=None,
        )

    async def list_collaborators(
        self, event_id: int, actor: UserEntity
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        await self._assert_can_manage_collaborators(event_id, actor)
        return await self._event_repo.list_collaborators_and_invitations(event_id)

    async def revoke_collaborator(
        self, event_id: int, target_user_id: int, actor: UserEntity
    ) -> None:
        event = await self._assert_can_manage_collaborators(event_id, actor)
        membership = await self._event_repo.get_user_event_role(
            event_id, target_user_id
        )
        if membership is None:
            raise EntityNotFoundError(
                "El usuario indicado no pertenece al equipo de este campamento."
            )
        if membership.get("es_creador") or event.creado_por_id == target_user_id:
            raise BusinessRuleViolationError(
                "No se puede revocar el acceso del creador original del campamento."
            )
        await self._event_repo.remove_user_event_role(event_id, target_user_id)

    async def revoke_invitation(
        self, event_id: int, invitation_id: int, actor: UserEntity
    ) -> None:
        await self._assert_can_manage_collaborators(event_id, actor)
        revoked = await self._event_repo.revoke_invitation(
            event_id, invitation_id
        )
        if not revoked:
            raise EntityNotFoundError(
                f"No se encontró la invitación id={invitation_id} en este campamento."
            )

    async def update_event(
        self,
        event_id: int,
        data: EventUpdate,
        actor: UserEntity,
    ) -> EventEntity:
        existing = await self._assert_can_manage_collaborators(event_id, actor)

        new_nombre = (
            data.nombre.strip() if data.nombre is not None else existing.nombre
        )
        new_inicio = (
            data.fecha_inicio
            if data.fecha_inicio is not None
            else existing.fecha_inicio
        )
        new_fin = (
            data.fecha_fin if data.fecha_fin is not None else existing.fecha_fin
        )
        if new_fin < new_inicio:
            raise BusinessRuleViolationError(
                "La fecha_fin no puede ser anterior a la fecha_inicio."
            )

        new_anio = (
            data.anio
            if data.anio is not None
            else (
                data.fecha_inicio.year
                if data.fecha_inicio is not None
                else existing.anio
            )
        )

        if (new_nombre != existing.nombre) or (new_anio != existing.anio):
            conflict = await self._event_repo.get_by_name_and_year(
                new_nombre, new_anio
            )
            if conflict is not None and conflict.id != event_id:
                raise EntityAlreadyExistsError(
                    f"Ya existe un evento llamado '{new_nombre}' para el año {new_anio}."
                )

        updated = await self._event_repo.update_event(
            event_id,
            nombre=new_nombre,
            anio=new_anio,
            ubicacion=(
                data.ubicacion.strip()
                if data.ubicacion is not None
                else None
            ),
            costo_base=data.costo_base,
            costo_profe=data.costo_profe,
            fecha_inicio=new_inicio,
            fecha_fin=new_fin,
        )
        updated.mi_rol = RoleName.ADMIN
        return updated

    async def update_event_status(
        self,
        event_id: int,
        status: EventStatus,
        actor: UserEntity,
    ) -> EventEntity:
        await self._assert_can_manage_collaborators(event_id, actor)
        updated = await self._event_repo.update_status(event_id, status)
        updated.mi_rol = RoleName.ADMIN
        return updated

    async def delete_event(
        self,
        event_id: int,
        actor: UserEntity,
    ) -> None:
        await self._assert_can_manage_collaborators(event_id, actor)
        deleted = await self._event_repo.delete_event(event_id)
        if not deleted:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
