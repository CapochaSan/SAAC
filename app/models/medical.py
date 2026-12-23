from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.repositories.sqlalchemy.models import PersonModel


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MedicalRecordModel(Base):
    """ORM model for sensitive participant medical records (Ficha Médica).

    Linked 1-to-1 to ``PersonModel`` (whose DNI is unique and normalized without dots).
    """

    __tablename__ = "medical_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    persona_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("persons.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )

    # Cobertura médica
    obra_social: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    numero_afiliado: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True
    )

    # Grupo sanguíneo y factor Rh (ej. A+, O+, B-, O-)
    grupo_sanguineo: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True, index=True
    )

    # Alergias y condiciones clínicas para actividades al aire libre
    alergias: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    afecciones_cardiacas: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    afecciones_asmaticas: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    condiciones_aire_libre: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )

    # Restricciones alimenticias y menús especiales (Cocina)
    restricciones_alimentarias: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    menu_especial: Mapped[Optional[str]] = mapped_column(
        String(200), nullable=True
    )

    # Tutor responsable y contacto de emergencia
    tutor_nombre: Mapped[Optional[str]] = mapped_column(
        String(200), nullable=True
    )
    tutor_telefono_emergencia: Mapped[Optional[str]] = mapped_column(
        String(50), nullable=True
    )

    # Enlaces a documentación digital (DNI dorso y reverso en Supabase Storage)
    dni_dorso_url: Mapped[Optional[str]] = mapped_column(
        String(500), nullable=True
    )
    dni_reverso_url: Mapped[Optional[str]] = mapped_column(
        String(500), nullable=True
    )

    observaciones_medicas: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    persona: Mapped["PersonModel"] = relationship(
        "PersonModel",
        back_populates="ficha_medica",
        lazy="select",
    )


class EventEmergencyInfoModel(Base):
    """ORM model for event-level emergency contacts and nearby hospitals."""

    __tablename__ = "event_emergency_info"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    evento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    contactos_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    hospitales_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
