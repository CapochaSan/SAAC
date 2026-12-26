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
from app.models.auth_verification import EmailVerificationCodeModel  # noqa: F401
from app.models.event_access import (  # noqa: F401
    EventInvitationModel,
    ExternalInviteModel,
    UserEventRoleModel,
)
from app.models.financial import ExpenseTransactionModel  # noqa: F401
from app.models.logistics import (  # noqa: F401
    TransportLogisticsModel,
    TransportVehicleModel,
    TransportVehiclePassengerModel,
)
from app.models.medical import MedicalRecordModel  # noqa: F401
from app.models.schedule import (  # noqa: F401
    ActivityCategoryModel,
    ScheduleActivityModel,
)
from app.models.subgroups import GroupAssignmentModel  # noqa: F401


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
    avatar_url: Mapped[Optional[str]] = mapped_column(
        String(500), nullable=True
    )
    google_sub: Mapped[Optional[str]] = mapped_column(
        String(128), unique=True, nullable=True, index=True
    )
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_external: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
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
        CheckConstraint(
            "costo_profe IS NULL OR costo_profe >= 0",
            name="ck_events_costo_profe_non_negative",
        ),
        Index("ix_events_anio_activo", "anio", "activo"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nombre: Mapped[str] = mapped_column(String(150), nullable=False)
    anio: Mapped[int] = mapped_column("anio", Integer, nullable=False, index=True)
    costo_base: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    costo_profe: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    ubicacion: Mapped[Optional[str]] = mapped_column(
        String(255), nullable=True
    )
    ubicacion_url: Mapped[Optional[str]] = mapped_column(
        String(500), nullable=True
    )
    coordenadas: Mapped[Optional[str]] = mapped_column(
        String(80), nullable=True
    )
    es_general_iglesia: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    ministerio_id: Mapped[Optional[str]] = mapped_column(
        String(80), nullable=True
    )
    ministerio_nombre: Mapped[Optional[str]] = mapped_column(
        String(150), nullable=True
    )
    creado_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    fecha_inicio: Mapped[date] = mapped_column(Date, nullable=False)
    fecha_fin: Mapped[date] = mapped_column(Date, nullable=False)
    hora_inicio: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    hora_fin: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    sami_agenda_event_id: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True
    )
    sincronizar_agenda_sami: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    permitir_solapamiento_cronograma: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    cronograma_hitos_por_dia: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_external: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE", index=True
    )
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
    sami_persona_id: Mapped[Optional[str]] = mapped_column(
        String(64), nullable=True, index=True
    )
    dni: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False, index=True
    )
    nombre_completo: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True
    )
    apellido: Mapped[Optional[str]] = mapped_column(
        String(120), nullable=True, index=True
    )
    nombre: Mapped[Optional[str]] = mapped_column(
        String(120), nullable=True, index=True
    )
    fecha_nacimiento: Mapped[date] = mapped_column(Date, nullable=False)
    sexo: Mapped[str] = mapped_column(String(20), nullable=False)
    direccion: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    tutor_nombre: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    tutor_telefono: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    telefono_personal: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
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
    ficha_medica: Mapped[Optional["MedicalRecordModel"]] = relationship(
        "MedicalRecordModel",
        back_populates="persona",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="select",
    )


class EnrollmentModel(Base):
    """ORM model for Event Enrollments (Inscripciones)."""

    __tablename__ = "enrollments"
    __table_args__ = (
        UniqueConstraint(
            "evento_id", "persona_id", name="uq_enrollments_evento_persona"
        ),
        CheckConstraint(
            "tarifa_asignada >= 0", name="ck_enrollments_tarifa_non_negative"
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
    estado_inscripcion: Mapped[str] = mapped_column(
        String(50), nullable=False, default="Pendiente"
    )
    estado_pago: Mapped[str] = mapped_column(
        String(30), nullable=False, default="SIN_SALDO_A_FAVOR"
    )
    tarifa_asignada: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00")
    )
    installment_template_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("installment_templates.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    tarifa_override_motivo: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    tarifa_override_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    tarifa_override_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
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


class PaymentModel(Base):
    """ORM model for direct payments (Efectivo / Transferencia)."""

    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("monto > 0", name="ck_payments_monto_positive"),
        Index("ix_payments_evento_metodo", "evento_id", "metodo_pago"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    inscripcion_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("enrollments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    metodo_pago: Mapped[str] = mapped_column(String(30), nullable=False)
    fecha_pago: Mapped[date] = mapped_column(Date, nullable=False)
    comprobante: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    observaciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cuota_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("event_installment_plans.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    concepto: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    registrado_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class SalesCreditModel(Base):
    """ORM model for self-financing fundraising sales credits (pizzas, locro, etc.)."""

    __tablename__ = "sales_credits"
    __table_args__ = (
        CheckConstraint("monto > 0", name="ck_sales_credits_monto_positive"),
        CheckConstraint(
            "porcentaje_cubierto >= 0",
            name="ck_sales_credits_porcentaje_non_negative",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    inscripcion_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("enrollments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actividad: Mapped[str] = mapped_column(String(150), nullable=False)
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    porcentaje_cubierto: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), nullable=False
    )
    fecha_acreditacion: Mapped[date] = mapped_column(Date, nullable=False)
    observaciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    registrado_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class OfferingFundModel(Base):
    """ORM model for incoming deposits to an event's offering pool (pozo de ofrendas)."""

    __tablename__ = "offering_funds"
    __table_args__ = (
        CheckConstraint(
            "monto_total > 0", name="ck_offering_funds_monto_positive"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    origen: Mapped[str] = mapped_column(String(150), nullable=False)
    monto_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    fecha_ingreso: Mapped[date] = mapped_column(Date, nullable=False)
    observaciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    registrado_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class OfferingAssignmentModel(Base):
    """ORM model for scholarships/subsidies assigned from offerings to participants."""

    __tablename__ = "offering_assignments"
    __table_args__ = (
        CheckConstraint(
            "monto > 0", name="ck_offering_assignments_monto_positive"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    inscripcion_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("enrollments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    offering_fund_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("offering_funds.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    motivo: Mapped[str] = mapped_column(String(255), nullable=False)
    fecha_asignacion: Mapped[date] = mapped_column(Date, nullable=False)
    asignado_por_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


from app.models.financial import (  # noqa: E402, F401
    CustomEnrollmentInstallmentModel,
    EventInstallmentPlanModel,
    ExpenseTransactionModel,
    InstallmentTemplateModel,
)
from app.models.medical import EventEmergencyInfoModel  # noqa: E402, F401
