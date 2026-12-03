from datetime import date
from decimal import Decimal

import pytest

from app.core.exceptions import DomainValidationError
from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    PersonEntity,
    RoleEntity,
    UserEntity,
)
from app.domain.enums import EstadoPago, RoleName, Sexo
from app.domain.value_objects import DNI, DateRange, MoneyAmount


def test_dni_normalization_and_validation() -> None:
    assert DNI("42.123.456").value == "42123456"
    assert DNI(" 38-999-111 ").value == "38999111"

    with pytest.raises(DomainValidationError):
        DNI("12345")

    with pytest.raises(DomainValidationError):
        DNI("ABC12345")


def test_date_range_and_event_entity() -> None:
    dr = DateRange(date(2026, 1, 10), date(2026, 1, 15))
    assert dr.duration_days == 6

    with pytest.raises(DomainValidationError):
        DateRange(date(2026, 1, 15), date(2026, 1, 10))

    event = EventEntity(
        nombre="  Campamento Verano  ",
        anio=2026,
        costo_base=Decimal("45000.5"),
        fecha_inicio=date(2026, 1, 10),
        fecha_fin=date(2026, 1, 15),
    )
    assert event.nombre == "Campamento Verano"
    assert event.costo_base == Decimal("45000.50")
    assert event.duration_days == 6


def test_money_amount_rejects_negative() -> None:
    with pytest.raises(DomainValidationError):
        MoneyAmount(Decimal("-10.00"))


def test_user_multi_role_checks() -> None:
    user = UserEntity(
        id=1,
        username="profe_cocina",
        email="multi@saac.local",
        nombre_completo="Ana Multirol",
        hashed_password="hash",
        roles=[
            RoleEntity(id=1, nombre=RoleName.PROFE),
            RoleEntity(id=2, nombre=RoleName.COCINA),
        ],
    )
    assert user.has_role(RoleName.PROFE) is True
    assert user.has_role(RoleName.COCINA) is True
    assert user.has_role(RoleName.ADMIN) is False
    assert user.has_any_role([RoleName.ADMIN, RoleName.COCINA]) is True
    assert user.has_any_role([RoleName.ADMIN, RoleName.TESORERO]) is False


def test_person_age_and_enrollment_settled() -> None:
    person = PersonEntity(
        dni="48.555.222",
        nombre_completo="Lucas Pérez",
        fecha_nacimiento=date(2010, 6, 15),
        sexo=Sexo.MASCULINO,
    )
    assert person.dni == "48555222"
    assert person.age_on(date(2026, 1, 10)) == 15
    assert person.age_on(date(2026, 7, 1)) == 16

    paid = EnrollmentEntity(evento_id=1, persona_id=1, estado_pago=EstadoPago.PAGADO)
    pending = EnrollmentEntity(
        evento_id=1, persona_id=1, estado_pago=EstadoPago.PENDIENTE
    )
    assert paid.is_settled is True
    assert pending.is_settled is False
