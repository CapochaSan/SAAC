"""Centralized phone sanitization and WhatsApp URL normalization utilities."""
from __future__ import annotations

import math
import re
from decimal import Decimal, InvalidOperation
from typing import Any, Optional
from urllib.parse import quote

_SCIENTIFIC_RE = re.compile(r"^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$")
_TRAILING_DECIMAL_ZEROS_RE = re.compile(r"[.,]0+$")
_AR_AREA_15_RE = re.compile(r"^(11|2\d{2,3}|3\d{2,3})15(\d{6,8})$")


def sanitize_phone(raw: Any) -> Optional[str]:
    """Normalize phone strings/numbers into clean digits (preserving explicit leading '+').

    - Handles Excel/pandas floats like 3514595252.0 and strings like "3572501703.00".
    - Handles scientific notation like "3.514595252e+9".
    - Strips trailing decimal zeros BEFORE stripping non-digit separators.
    - Returns None when no digits remain.
    """
    if raw is None:
        return None

    if isinstance(raw, bool):
        return None

    if isinstance(raw, int):
        s = str(raw)
    elif isinstance(raw, float):
        if not math.isfinite(raw):
            return None
        s = str(int(round(raw)))
    elif isinstance(raw, Decimal):
        if not raw.is_finite():
            return None
        s = str(int(raw.to_integral_value()))
    else:
        s = str(raw).strip()

    if not s:
        return None

    if _SCIENTIFIC_RE.match(s):
        try:
            d = Decimal(s.replace(",", "."))
            if not d.is_finite():
                return None
            s = str(int(d.to_integral_value()))
        except (InvalidOperation, ValueError):
            return None

    # Strip trailing decimal zeros BEFORE removing separators
    s = _TRAILING_DECIMAL_ZEROS_RE.sub("", s)

    has_explicit_plus = s.lstrip().startswith("+")
    digits = re.sub(r"\D", "", s)
    if not digits:
        return None

    return f"+{digits}" if has_explicit_plus else digits


def _normalize_argentina_digits(raw_digits: str) -> str:
    digits = raw_digits

    if digits.startswith("54"):
        rest = digits[2:]
        if rest.startswith("0"):
            rest = rest[1:]
        had_nine = rest.startswith("9")
        if had_nine:
            rest = rest[1:]
        if len(rest) == 12:
            m = _AR_AREA_15_RE.match(rest)
            if m and len(f"{m.group(1)}{m.group(2)}") == 10:
                rest = f"{m.group(1)}{m.group(2)}"
        if len(rest) == 10:
            return f"549{rest}"
        return f"549{rest}" if had_nine else f"54{rest}"

    if digits.startswith("0"):
        digits = digits[1:]

    if 11 <= len(digits) <= 13:
        m = _AR_AREA_15_RE.match(digits)
        if m and len(f"{m.group(1)}{m.group(2)}") == 10:
            digits = f"{m.group(1)}{m.group(2)}"

    if len(digits) == 10:
        return f"549{digits}"

    return digits


def format_whatsapp_url(raw: Any, message: Optional[str] = None) -> Optional[str]:
    """Generate a canonical https://wa.me/<digits> URL.

    - Respects explicit international prefixes other than Argentina (+55, +1, +34, ...).
    - Treats numbers starting with 351 (or any Argentine area code) without explicit '+'
      as Argentina (never Portugal +351).
    """
    cleaned = sanitize_phone(raw)
    if not cleaned:
        return None

    if cleaned.startswith("+"):
        digits = cleaned[1:]
        if not digits:
            return None
        if digits.startswith("54"):
            final_digits = _normalize_argentina_digits(digits)
        else:
            final_digits = digits
    elif cleaned.startswith("00") and len(cleaned) >= 12:
        after_00 = cleaned[2:]
        if after_00.startswith("54"):
            final_digits = _normalize_argentina_digits(after_00)
        else:
            final_digits = after_00
    else:
        final_digits = _normalize_argentina_digits(cleaned)

    if not final_digits:
        return None

    base = f"https://wa.me/{final_digits}"
    if message:
        return f"{base}?text={quote(message, safe='')}"
    return base
