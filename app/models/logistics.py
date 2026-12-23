from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TransportLogisticsModel(Base):
    """ORM model for individual bus transport confirmation (LogisticaTransporte)."""

    __tablename__ = "transport_logistics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    inscripcion_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("enrollments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    viaja_ida: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    viaja_vuelta: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    check_in_ida: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    check_in_vuelta: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    observaciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class TransportVehicleModel(Base):
    """ORM model for multi-vehicle camp transport (Colectivo, Trafic, Combi, Auto)."""

    __tablename__ = "transport_vehicles"
    __table_args__ = (
        CheckConstraint(
            "capacidad_asientos >= 1", name="ck_transport_vehicles_capacidad_pos"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    nombre: Mapped[str] = mapped_column(String(120), nullable=False)
    tipo: Mapped[str] = mapped_column(
        String(30), nullable=False, default="COLECTIVO"
    )
    capacidad_asientos: Mapped[int] = mapped_column(Integer, nullable=False)
    patente_opcional: Mapped[Optional[str]] = mapped_column(
        String(30), nullable=True
    )
    responsable_nombre: Mapped[Optional[str]] = mapped_column(
        String(120), nullable=True
    )
    responsable_telefono: Mapped[Optional[str]] = mapped_column(
        String(50), nullable=True
    )
    observaciones: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tramo: Mapped[str] = mapped_column(
        String(20), nullable=False, default="AMBOS"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class TransportVehiclePassengerModel(Base):
    """ORM model assigning an enrollment to a single vehicle per leg (IDA / VUELTA)."""

    __tablename__ = "transport_vehicle_passengers"
    __table_args__ = (
        UniqueConstraint(
            "evento_id",
            "inscripcion_id",
            "tramo",
            name="uq_transport_event_insc_tramo",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    vehicle_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("transport_vehicles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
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
    tramo: Mapped[str] = mapped_column(String(10), nullable=False)
    subio: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
