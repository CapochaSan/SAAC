"""Async email sender for SAAC verification codes (Brevo HTTPS API + SMTP fallback)."""
from __future__ import annotations

import asyncio
import html
import logging
import smtplib
from email.message import EmailMessage
from typing import Tuple

import httpx

from app.core.config import settings
from app.core.exceptions import BusinessRuleViolationError

logger = logging.getLogger("saac.email")

BREVO_SMTP_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"


def _build_verification_email_parts(
    *, nombre_completo: str, code: str
) -> Tuple[str, str, str]:
    subject = f"Tu código de verificación de SAAC: {code}"
    text_body = (
        f"¡Hola {nombre_completo}!\n\n"
        f"Tu código de verificación para crear tu cuenta en SAAC es:\n\n"
        f"    {code}\n\n"
        f"Este código vence en 15 minutos.\n"
        f"Si no solicitaste crear una cuenta, podés ignorar este mensaje.\n\n"
        f"— Equipo SAAC"
    )
    safe_name = html.escape(nombre_completo)
    safe_code = html.escape(code)
    html_body = (
        "<div style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; "
        "max-width: 480px; margin: 0 auto; padding: 24px; background: #fafaf9; border-radius: 16px;\">"
        "<div style=\"background: #ffffff; border: 1px solid #e7e5e4; border-radius: 14px; padding: 28px;\">"
        "<h2 style=\"margin: 0 0 8px 0; color: #1b4332; font-size: 20px;\">SAAC · Campamentos</h2>"
        f"<p style=\"margin: 0 0 16px 0; color: #44403c; font-size: 14px;\">¡Hola <strong>{safe_name}</strong>!</p>"
        "<p style=\"margin: 0 0 18px 0; color: #57534e; font-size: 14px;\">"
        "Ingresá el siguiente código de 6 dígitos en la pantalla de registro para verificar tu correo:"
        "</p>"
        "<div style=\"text-align: center; background: #f0fdf4; border: 1px solid #bbf7d0; "
        "border-radius: 12px; padding: 16px; margin: 0 0 18px 0;\">"
        f"<span style=\"font-family: monospace; font-size: 32px; font-weight: 800; "
        f"letter-spacing: 8px; color: #166534;\">{safe_code}</span>"
        "</div>"
        "<p style=\"margin: 0; color: #78716c; font-size: 12px;\">"
        "Este código vence en 15 minutos. Si no solicitaste crear una cuenta, podés ignorar este mensaje."
        "</p>"
        "</div>"
        "</div>"
    )
    return subject, text_body, html_body


async def _send_via_brevo(
    *,
    to_email: str,
    nombre_completo: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    sender_email = settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USER.strip()
    if not sender_email:
        raise BusinessRuleViolationError(
            "Falta configurar la variable de entorno SMTP_FROM_EMAIL con el correo remitente verificado en Brevo."
        )

    sender_name = settings.SMTP_FROM_NAME.strip() or "SAAC Campamentos"
    payload = {
        "sender": {"name": sender_name, "email": sender_email},
        "to": [{"email": to_email, "name": nombre_completo}],
        "subject": subject,
        "htmlContent": html_body,
        "textContent": text_body,
    }
    headers = {
        "api-key": settings.BREVO_API_KEY.strip(),
        "content-type": "application/json",
        "accept": "application/json",
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            BREVO_SMTP_EMAIL_URL,
            json=payload,
            headers=headers,
        )

    if response.status_code >= 400:
        detail = response.text[:300]
        logger.error(
            "[SAAC Email] Brevo devolvió HTTP %s al enviar a %s: %s",
            response.status_code,
            to_email,
            detail,
        )
        raise BusinessRuleViolationError(
            f"No se pudo enviar el correo de verificación (Brevo HTTP {response.status_code}). "
            "Verificá que BREVO_API_KEY tenga permiso 'Transactional email: All' y que SMTP_FROM_EMAIL "
            "esté verificado en Brevo → Senders."
        )

    logger.info("[SAAC Email] Código de verificación enviado vía Brevo API a %s.", to_email)


def _send_smtp_sync(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    msg = EmailMessage()
    sender_email = settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USER.strip()
    sender_name = settings.SMTP_FROM_NAME.strip() or "SAAC Campamentos"
    msg["Subject"] = subject
    msg["From"] = f"{sender_name} <{sender_email}>"
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=15) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER.strip() and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER.strip(), settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_verification_code_email(
    *, to_email: str, nombre_completo: str, code: str
) -> Tuple[bool, str]:
    """Send a 6-digit registration code via Brevo HTTPS API or SMTP.

    Returns ``(sent_successfully, delivery_mode)`` where ``delivery_mode`` is
    ``"brevo"``, ``"smtp"``, or ``"fallback"`` if neither provider is configured.
    """
    subject, text_body, html_body = _build_verification_email_parts(
        nombre_completo=nombre_completo,
        code=code,
    )

    if settings.BREVO_API_KEY.strip():
        await _send_via_brevo(
            to_email=to_email,
            nombre_completo=nombre_completo,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
        return True, "brevo"

    if settings.SMTP_HOST.strip():
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(
            None,
            _send_smtp_sync,
            to_email,
            subject,
            text_body,
            html_body,
        )
        return True, "smtp"

    logger.warning(
        "[SAAC Email] Ni BREVO_API_KEY ni SMTP_HOST están configurados. "
        "Código de verificación para %s: %s",
        to_email,
        code,
    )
    return False, "fallback"
