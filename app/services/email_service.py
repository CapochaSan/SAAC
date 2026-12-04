"""Lightweight async-friendly SMTP email sender for SAAC verification codes."""
from __future__ import annotations

import asyncio
import logging
import smtplib
from email.message import EmailMessage
from typing import Tuple

from app.core.config import settings

logger = logging.getLogger("saac.email")


def _send_smtp_sync(to_email: str, subject: str, body_text: str) -> None:
    msg = EmailMessage()
    sender = settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USER.strip()
    msg["Subject"] = subject
    msg["From"] = f"SAAC Campamentos <{sender}>"
    msg["To"] = to_email
    msg.set_content(body_text)

    with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=15) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER.strip() and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER.strip(), settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_verification_code_email(
    *, to_email: str, nombre_completo: str, code: str
) -> Tuple[bool, str]:
    """Send a 6-digit registration code via SMTP.

    Returns ``(sent_via_smtp, delivery_mode)`` where delivery_mode is ``"smtp"``
    or ``"fallback"`` if SMTP credentials are not configured yet.
    """
    if not settings.SMTP_HOST.strip():
        logger.warning(
            "[SAAC Email] SMTP_HOST no configurado. Código de verificación para %s: %s",
            to_email,
            code,
        )
        return False, "fallback"

    subject = f"Tu código de verificación de SAAC: {code}"
    body = (
        f"¡Hola {nombre_completo}!\n\n"
        f"Tu código de verificación para crear tu cuenta en SAAC es:\n\n"
        f"    {code}\n\n"
        f"Este código vence en 15 minutos.\n"
        f"Si no solicitaste crear una cuenta, podés ignorar este mensaje.\n\n"
        f"— Equipo SAAC"
    )
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, _send_smtp_sync, to_email, subject, body)
    return True, "smtp"
