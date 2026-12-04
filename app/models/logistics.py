from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Text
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
