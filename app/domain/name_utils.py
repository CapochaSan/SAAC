from __future__ import annotations

import re
from typing import Optional, Tuple

_TWO_WORD_SURNAME_PREFIXES = {
    ("de", "la"),
    ("de", "los"),
    ("de", "las"),
    ("del", "los"),
}

_ONE_WORD_SURNAME_PREFIXES = {
    "de",
    "del",
    "la",
    "las",
    "los",
    "san",
    "santa",
    "van",
    "von",
    "di",
    "da",
    "mc",
    "mac",
}


def split_spanish_full_name(full_name: str) -> Tuple[str, str]:
    """Split a full name into (apellido, nombre) with Spanish compound-surname rules.

    Supports both ``"Apellido, Nombre"`` and ``"Apellido Nombre..."`` formats.
    Single-word strings are placed in ``apellido`` with ``nombre=""``.
    """
    cleaned = re.sub(r"\s+", " ", (full_name or "").strip())
    if not cleaned:
        return ("", "")

    if "," in cleaned:
        left, right = cleaned.split(",", 1)
        return (left.strip(), right.strip())

    tokens = cleaned.split(" ")
    if len(tokens) == 1:
        return (tokens[0], "")

    # Check 2-word compound surname prefixes (e.g., "de la Horra Sabrina")
    if len(tokens) >= 3:
        two_prefix = (tokens[0].lower(), tokens[1].lower())
        if two_prefix in _TWO_WORD_SURNAME_PREFIXES:
            # Consume prefix + main surname token (+ keep any remaining as nombre)
            apellido = " ".join(tokens[:3])
            nombre = " ".join(tokens[3:])
            return (apellido.strip(), nombre.strip())

    # Check 1-word compound surname prefixes (e.g., "Del Valle Juan", "San Martín José")
    if tokens[0].lower() in _ONE_WORD_SURNAME_PREFIXES and len(tokens) >= 2:
        apellido = " ".join(tokens[:2])
        nombre = " ".join(tokens[2:])
        return (apellido.strip(), nombre.strip())

    # Default Spanish camp convention: "Apellido Nombre..."
    return (tokens[0].strip(), " ".join(tokens[1:]).strip())


def compose_full_name(
    apellido: Optional[str],
    nombre: Optional[str],
    fallback: Optional[str] = None,
) -> str:
    """Compose ``nombre_completo`` as ``"Apellido Nombre"`` preserving clean spacing."""
    ap = (apellido or "").strip()
    nom = (nombre or "").strip()
    if ap or nom:
        return f"{ap} {nom}".strip()
    return (fallback or "").strip()


def resolve_person_names(
    nombre_completo: Optional[str] = None,
    apellido: Optional[str] = None,
    nombre: Optional[str] = None,
) -> Tuple[str, str, str]:
    """Return ``(apellido, nombre, nombre_completo)`` keeping backward compatibility.

    - If ``apellido`` or ``nombre`` is explicitly provided, derives ``nombre_completo``.
    - If only ``nombre_completo`` is provided, preserves it verbatim (trimmed) and
      derives ``(apellido, nombre)`` via ``split_spanish_full_name``.
    """
    ap_clean = (apellido or "").strip()
    nom_clean = (nombre or "").strip()
    full_clean = (nombre_completo or "").strip()

    if ap_clean or nom_clean:
        return (
            ap_clean,
            nom_clean,
            full_clean or compose_full_name(ap_clean, nom_clean, full_clean),
        )

    derived_ap, derived_nom = split_spanish_full_name(full_clean)
    return (derived_ap, derived_nom, full_clean)
