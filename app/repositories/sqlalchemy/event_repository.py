from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EntityNotFoundError
from app.domain.entities import EventEntity
from app.domain.enums import EventStatus, RoleName
from app.models.event_access import EventInvitationModel, UserEventRoleModel
from app.repositories.interfaces import EventRepositoryInterface
from app.repositories.sqlalchemy.mappers import event_model_to_entity
from app.repositories.sqlalchemy.models import EventModel, UserModel


class SQLAlchemyEventRepository(EventRepositoryInterface):
    """Async SQLAlchemy implementation of EventRepositoryInterface."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, event: EventEntity) -> EventEntity:
        model = EventModel(
            nombre=event.nombre,
            anio=event.anio,
            costo_base=event.costo_base,
            costo_profe=event.costo_profe,
            ubicacion=event.ubicacion,
            creado_por_id=event.creado_por_id,
            fecha_inicio=event.fecha_inicio,
            fecha_fin=event.fecha_fin,
            activo=event.status == EventStatus.ACTIVE,
            status=event.status.value,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return event_model_to_entity(model, mi_rol=event.mi_rol)

    async def get_by_id(self, event_id: int) -> Optional[EventEntity]:
        stmt = select(EventModel).where(EventModel.id == event_id)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def get_by_name_and_year(
        self, nombre: str, anio: int
    ) -> Optional[EventEntity]:
        stmt = select(EventModel).where(
            EventModel.nombre == nombre,
            EventModel.anio == anio,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def get_latest_active(self) -> Optional[EventEntity]:
        stmt = (
            select(EventModel)
            .where(EventModel.activo.is_(True))
            .order_by(
                EventModel.anio.desc(),
                EventModel.fecha_inicio.desc(),
                EventModel.id.desc(),
            )
            .limit(1)
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return event_model_to_entity(model) if model else None

    async def list_events(
        self,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        stmt = select(EventModel)

        if anio is not None:
            stmt = stmt.where(EventModel.anio == anio)
        if activo is not None:
            stmt = stmt.where(EventModel.activo == activo)

        stmt = (
            stmt.order_by(EventModel.anio.desc(), EventModel.fecha_inicio.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(stmt)
        return [event_model_to_entity(model) for model in result.scalars().all()]

    async def list_events_for_user(
        self,
        user_id: int,
        is_super_admin: bool,
        *,
        anio: Optional[int] = None,
        activo: Optional[bool] = None,
        status: Optional[EventStatus] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[EventEntity]:
        if is_super_admin:
            stmt = select(EventModel, UserEventRoleModel.rol_evento_acceso).outerjoin(
                UserEventRoleModel,
                (UserEventRoleModel.evento_id == EventModel.id)
                & (UserEventRoleModel.user_id == user_id),
            )
        else:
            stmt = (
                select(EventModel, UserEventRoleModel.rol_evento_acceso)
                .outerjoin(
                    UserEventRoleModel,
                    (UserEventRoleModel.evento_id == EventModel.id)
                    & (UserEventRoleModel.user_id == user_id),
                )
                .where(
                    or_(
                        UserEventRoleModel.user_id == user_id,
                        EventModel.creado_por_id == user_id,
                    )
                )
            )

        if anio is not None:
            stmt = stmt.where(EventModel.anio == anio)
        if activo is not None:
            stmt = stmt.where(EventModel.activo == activo)
        if status is not None:
            stmt = stmt.where(EventModel.status == status.value)

        stmt = (
            stmt.order_by(
                EventModel.anio.desc(),
                EventModel.fecha_inicio.desc(),
                EventModel.id.desc(),
            )
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(stmt)
        entities: List[EventEntity] = []
        for event_model, role_str in result.all():
            if role_str:
                try:
                    mi_rol = RoleName(role_str)
                except ValueError:
                    mi_rol = RoleName.PROFE
            elif is_super_admin or event_model.creado_por_id == user_id:
                mi_rol = RoleName.ADMIN
            else:
                mi_rol = None
            entities.append(event_model_to_entity(event_model, mi_rol=mi_rol))
        return entities

    async def assign_user_event_role(
        self,
        *,
        user_id: int,
        evento_id: int,
        rol: RoleName,
        es_creador: bool = False,
        invitado_por_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        stmt = select(UserEventRoleModel).where(
            UserEventRoleModel.user_id == user_id,
            UserEventRoleModel.evento_id == evento_id,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            model = UserEventRoleModel(
                user_id=user_id,
                evento_id=evento_id,
                rol_evento_acceso=rol.value,
                es_creador=es_creador,
                invitado_por_id=invitado_por_id,
            )
            self._session.add(model)
        else:
            model.rol_evento_acceso = rol.value
            if es_creador:
                model.es_creador = True
            if invitado_por_id is not None:
                model.invitado_por_id = invitado_por_id
        await self._session.flush()
        await self._session.refresh(model)
        return {
            "id": model.id,
            "user_id": model.user_id,
            "evento_id": model.evento_id,
            "rol": RoleName(model.rol_evento_acceso),
            "es_creador": model.es_creador,
            "created_at": model.created_at,
        }

    async def get_user_event_role(
        self, evento_id: int, user_id: int
    ) -> Optional[Dict[str, Any]]:
        stmt = select(UserEventRoleModel).where(
            UserEventRoleModel.evento_id == evento_id,
            UserEventRoleModel.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            return None
        return {
            "id": model.id,
            "user_id": model.user_id,
            "evento_id": model.evento_id,
            "rol": RoleName(model.rol_evento_acceso),
            "es_creador": model.es_creador,
            "created_at": model.created_at,
        }

    async def remove_user_event_role(
        self, evento_id: int, user_id: int
    ) -> bool:
        stmt = select(UserEventRoleModel).where(
            UserEventRoleModel.evento_id == evento_id,
            UserEventRoleModel.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            return False
        await self._session.delete(model)
        await self._session.flush()
        return True

    async def upsert_invitation(
        self,
        *,
        evento_id: int,
        email: str,
        rol: RoleName,
        estado: str,
        invitado_por_id: Optional[int] = None,
        accepted_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        normalized_email = email.strip().lower()
        stmt = select(EventInvitationModel).where(
            EventInvitationModel.evento_id == evento_id,
            func.lower(EventInvitationModel.email) == normalized_email,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            model = EventInvitationModel(
                evento_id=evento_id,
                email=normalized_email,
                rol_evento_acceso=rol.value,
                estado=estado,
                invitado_por_id=invitado_por_id,
                accepted_at=accepted_at,
            )
            self._session.add(model)
        else:
            model.rol_evento_acceso = rol.value
            model.estado = estado
            model.invitado_por_id = invitado_por_id
            model.accepted_at = accepted_at
        await self._session.flush()
        await self._session.refresh(model)
        return {
            "id": model.id,
            "evento_id": model.evento_id,
            "email": model.email,
            "rol": RoleName(model.rol_evento_acceso),
            "estado": model.estado,
            "created_at": model.created_at,
            "accepted_at": model.accepted_at,
        }

    async def list_collaborators_and_invitations(
        self, evento_id: int
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        collab_stmt = (
            select(UserEventRoleModel, UserModel)
            .join(UserModel, UserEventRoleModel.user_id == UserModel.id)
            .where(UserEventRoleModel.evento_id == evento_id)
            .order_by(
                UserEventRoleModel.es_creador.desc(),
                UserModel.nombre_completo.asc(),
            )
        )
        collab_res = await self._session.execute(collab_stmt)
        collaborators: List[Dict[str, Any]] = []
        for role_row, user_row in collab_res.all():
            collaborators.append(
                {
                    "user_id": user_row.id,
                    "nombre_completo": user_row.nombre_completo,
                    "email": user_row.email,
                    "avatar_url": user_row.avatar_url,
                    "is_external": bool(getattr(user_row, "is_external", False)),
                    "rol": RoleName(role_row.rol_evento_acceso),
                    "es_creador": role_row.es_creador,
                    "created_at": role_row.created_at,
                }
            )

        inv_stmt = (
            select(EventInvitationModel)
            .where(
                EventInvitationModel.evento_id == evento_id,
                EventInvitationModel.estado == "PENDING",
            )
            .order_by(EventInvitationModel.created_at.desc())
        )
        inv_res = await self._session.execute(inv_stmt)
        invitations: List[Dict[str, Any]] = [
            {
                "id": inv.id,
                "evento_id": inv.evento_id,
                "email": inv.email,
                "rol": RoleName(inv.rol_evento_acceso),
                "estado": inv.estado,
                "created_at": inv.created_at,
                "accepted_at": inv.accepted_at,
            }
            for inv in inv_res.scalars().all()
        ]
        return collaborators, invitations

    async def revoke_invitation(
        self, evento_id: int, invitation_id: int
    ) -> bool:
        stmt = select(EventInvitationModel).where(
            EventInvitationModel.evento_id == evento_id,
            EventInvitationModel.id == invitation_id,
        )
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        if model is None:
            return False
        model.estado = "REVOKED"
        await self._session.flush()
        return True

    async def claim_pending_invitations_for_user(
        self, user_id: int, email: str
    ) -> int:
        normalized_email = email.strip().lower()
        stmt = select(EventInvitationModel).where(
            func.lower(EventInvitationModel.email) == normalized_email,
            EventInvitationModel.estado == "PENDING",
        )
        result = await self._session.execute(stmt)
        pending = list(result.scalars().all())
        if not pending:
            return 0

        now = datetime.now(timezone.utc)
        claimed = 0
        for inv in pending:
            try:
                rol = RoleName(inv.rol_evento_acceso)
            except ValueError:
                rol = RoleName.PROFE
            await self.assign_user_event_role(
                user_id=user_id,
                evento_id=inv.evento_id,
                rol=rol,
                es_creador=False,
                invitado_por_id=inv.invitado_por_id,
            )
            inv.estado = "ACCEPTED"
            inv.accepted_at = now
            claimed += 1

        await self._session.flush()
        return claimed

    async def update_event(
        self,
        event_id: int,
        *,
        nombre: Optional[str] = None,
        anio: Optional[int] = None,
        ubicacion: Optional[str] = None,
        costo_base: Optional[Decimal] = None,
        costo_profe: Optional[Decimal] = None,
        fecha_inicio: Optional[date] = None,
        fecha_fin: Optional[date] = None,
    ) -> EventEntity:
        stmt = select(EventModel).where(EventModel.id == event_id)
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        if nombre is not None:
            model.nombre = nombre
        if anio is not None:
            model.anio = anio
        if ubicacion is not None:
            model.ubicacion = ubicacion
        if costo_base is not None:
            model.costo_base = costo_base
        if costo_profe is not None:
            model.costo_profe = costo_profe
        if fecha_inicio is not None:
            model.fecha_inicio = fecha_inicio
        if fecha_fin is not None:
            model.fecha_fin = fecha_fin

        await self._session.flush()
        await self._session.refresh(model)
        return event_model_to_entity(model)

    async def update_status(
        self, event_id: int, status: EventStatus
    ) -> EventEntity:
        stmt = select(EventModel).where(EventModel.id == event_id)
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        model.status = status.value
        model.activo = status == EventStatus.ACTIVE
        await self._session.flush()
        await self._session.refresh(model)
        return event_model_to_entity(model)

    async def delete_event(self, event_id: int) -> bool:
        stmt = select(EventModel).where(EventModel.id == event_id)
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            return False
        await self._session.delete(model)
        await self._session.flush()
        return True
