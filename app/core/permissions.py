"""Centralized RBAC role policies and permission helpers (ERS v1.0 RNF-1.2).

Segregates sensitive health data and financial data strictly by operational role:
- Sensitive medical & dietary data: Admin, Profe, Cocina, Medico (excludes Tesorero-only).
- Financial statements & accounting: Admin, Tesorero (and Profe for statements);
  strictly excludes Cocina and Medico from financial information.
"""
from __future__ import annotations

from typing import Tuple

from app.core.exceptions import AuthorizationError
from app.domain.entities import UserEntity
from app.domain.enums import RoleName

# Sensitive health & dietary data access (RF-2.2, RNF-1.2)
MEDICAL_READ_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.PROFE,
    RoleName.COCINA,
    RoleName.MEDICO,
)

# Manual editing of medical records from admin/medical panel
MEDICAL_WRITE_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.PROFE,
    RoleName.MEDICO,
)

# Kitchen summary report access (dietary restrictions & special menus only)
KITCHEN_REPORT_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.PROFE,
    RoleName.COCINA,
    RoleName.MEDICO,
)

# Financial management (explicitly excludes Cocina and Medico)
FINANCIAL_ADMIN_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.TESORERO,
)

# Individual account statement visibility (explicitly excludes Cocina and Medico)
FINANCIAL_STATEMENT_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.TESORERO,
    RoleName.PROFE,
)

# Subgroups & logistics operations (RF-4.x, RF-5.1, CU-03)
SUBGROUP_LOGISTICS_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.PROFE,
    RoleName.ENCARGADO_PIEZA,
)

# Operational reports & insurance export (RF-5.2, RF-5.4, CU-04)
OPERATIONAL_REPORTS_ROLES: Tuple[RoleName, ...] = (
    RoleName.ADMIN,
    RoleName.PROFE,
    RoleName.TESORERO,
    RoleName.ENCARGADO_PIEZA,
)


def assert_user_has_any_role(
    user: UserEntity,
    allowed_roles: Tuple[RoleName, ...],
    *,
    resource_name: str = "este recurso",
) -> None:
    """Raise AuthorizationError if the user does not hold at least one allowed role."""
    if not user.has_any_role(allowed_roles):
        roles_str = ", ".join(role.value for role in allowed_roles)
        raise AuthorizationError(
            f"Acceso denegado a {resource_name}. "
            f"Se requiere alguno de los roles autorizados: {roles_str}."
        )


def can_access_medical_data(user: UserEntity) -> bool:
    """Return True if the user is authorized to consult sensitive medical/dietary records."""
    return user.has_any_role(MEDICAL_READ_ROLES)


def can_access_financial_data(user: UserEntity) -> bool:
    """Return True if the user is authorized to view financial summaries / accounting."""
    return user.has_any_role(FINANCIAL_ADMIN_ROLES)


def can_view_account_statement(user: UserEntity) -> bool:
    """Return True if the user is authorized to view individual account statements."""
    return user.has_any_role(FINANCIAL_STATEMENT_ROLES)
