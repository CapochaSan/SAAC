from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


user_roles_table = Table(
    "user_roles",
    Base.metadata,
    Column(
        "user_id",
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "role_id",
        Integer,
        ForeignKey("roles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class RoleModel(Base):
    """ORM model for RBAC roles (Admin, Tesorero, Cocina, Profe, EncargadoPieza)."""

    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    descripcion: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    users: Mapped[List["UserModel"]] = relationship(
        "UserModel",
        secondary=user_roles_table,
        back_populates="roles",
        lazy="select",
    )


class UserModel(Base):
    """ORM model for authenticated system users with multi-role support."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    email: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )
    nombre_completo: Mapped[str] = mapped_column(String(200), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    roles: Mapped[List[RoleModel]] = relationship(
        "RoleModel",
        secondary=user_roles_table,
        back_populates="users",
        lazy="selectin",
    )


class EventModel(Base):
    """ORM model for Camps / Events."""

    __tablename__ = "events"
    __table_args__ = (
        UniqueConstraint("nombre", "anio", name="uq_events_nombre_anio"),
        CheckConstraint("fecha_fin >= fecha_inicio", name="ck_events_fecha_rango"),
        CheckConstraint("costo_base >= 0", name="ck_events_costo_base_non_negative"),
        Index("ix_events_anio_activo", "anio", "activo"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = mapped_column(String(150), nullable=False)
    anio: Mapped[int] = mapped_column("anio", Integer, nullable=False, index=True)
    costo_base: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    fecha_inicio: Mapped[date] = mapped_column(Date, nullable=False)
    fecha_fin: Mapped[date] = mapped_column(Date, nullable=False)
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    inscripciones: Mapped[List["EnrollmentModel"]] = relationship(
        "EnrollmentModel",
        back_populates="evento",
        cascade="all, delete-orphan",
        lazy="select",
    )


class PersonModel(Base):
    """ORM model for People (campers, leaders, kitchen, staff)."""

    __tablename__ = "persons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dni: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False, index=True
    )
    nombre_completo: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True
    )
    fecha_nacimiento: Mapped[date] = mapped_column(Date, nullable=False)
    sexo: Mapped[str] = mapped_column(String(20), nullable=False)
    direccion: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    tutor_nombre: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    tutor_telefono: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    inscripciones: Mapped[List["EnrollmentModel"]] = relationship(
        "EnrollmentModel",
        back_populates="persona",
        lazy="select",
    )


class EnrollmentModel(Base):
    """ORM model for Event Enrollments (Inscripciones)."""

    __tablename__ = "enrollments"
    __table_args__ = (
        UniqueConstraint(
            "evento_id", "persona_id", name="uq_enrollments_evento_persona"
        ),
        Index("ix_enrollments_evento_rol", "evento_id", "rol_evento"),
        Index("ix_enrollments_evento_pago", "evento_id", "estado_pago"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    persona_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("persons.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    rol_evento: Mapped[str] = mapped_column(
        String(50), nullable=False, default="Acampante"
    )
    estado_pago: Mapped[str] = mapped_column(
        String(30), nullable=False, default="Pendiente"
    )
    va_colectivo_ida: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    va_colectivo_vuelta: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    obra_social: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    grupo_sanguineo: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    alergias_condiciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    restriccion_alimentaria: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    evento: Mapped[EventModel] = relationship(
        "EventModel",
        back_populates="inscripciones",
        lazy="select",
    )
    persona: Mapped[PersonModel] = relationship(
        "PersonModel",
        back_populates="inscripciones",
        lazy="selectin",
    )
