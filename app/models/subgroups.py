from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class GroupAssignmentModel(Base):
    """ORM model for multidimensional subgroup assignments (AsignacionGrupo).

    Supports:
    - EQUIPO_COMPETICION (competition teams with optional es_capitan flag)
    - HABITACION (sex-segregated rooms with max bed capacity)
    - DEVOCIONAL (pastoral groups with optional leader/tutor person)
    - CUADRANTE_SERVICIO (cleaning & camp service shift schedules)

    Enforces UNIQUE(inscripcion_id, tipo_grupo) so each participant belongs to
    at most one group per dimension within an event.
    """

    __tablename__ = "group_assignments"
    __table_args__ = (
        UniqueConstraint(
            "inscripcion_id",
            "tipo_grupo",
            name="uq_group_assignments_inscripcion_tipo",
        ),
        CheckConstraint(
            "cupo_maximo IS NULL OR cupo_maximo > 0",
            name="ck_group_assignments_cupo_positive",
        ),
        Index(
            "ix_group_assignments_evento_tipo_nombre",
            "evento_id",
            "tipo_grupo",
            "nombre_grupo",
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
    tipo_grupo: Mapped[str] = mapped_column(String(40), nullable=False)
    nombre_grupo: Mapped[str] = mapped_column(String(150), nullable=False)
    color: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    es_capitan: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    cupo_maximo: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sexo_permitido: Mapped[Optional[str]] = mapped_column(
        String(20), nullable=True
    )
    profe_responsable_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("persons.id", ondelete="SET NULL"),
        nullable=True,
    )
    notas: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
