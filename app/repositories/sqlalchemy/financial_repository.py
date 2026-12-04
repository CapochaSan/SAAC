from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.entities import (
    ExpenseTransactionEntity,
    OfferingAssignmentEntity,
    OfferingFundEntity,
    PaymentEntity,
    SalesCreditEntity,
)
from app.domain.enums import EstadoPago, ExpenseCategory, MetodoPago
from app.domain.financial_rules import ZERO, quantize_money
from app.models.financial import ExpenseTransactionModel
from app.repositories.interfaces import FinancialRepositoryInterface
from app.repositories.sqlalchemy.mappers import (
    expense_model_to_entity,
    offering_assignment_model_to_entity,
    offering_fund_model_to_entity,
    payment_model_to_entity,
    sales_credit_model_to_entity,
)
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    OfferingAssignmentModel,
    OfferingFundModel,
    PaymentModel,
    PersonModel,
    SalesCreditModel,
)


def _to_decimal(value: object) -> Decimal:
    if value is None:
        return ZERO
    return quantize_money(Decimal(str(value)))


class SQLAlchemyFinancialRepository(FinancialRepositoryInterface):
    """Async SQLAlchemy implementation for financial transactions and reporting."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_payment(self, payment: PaymentEntity) -> PaymentEntity:
        model = PaymentModel(
            inscripcion_id=payment.inscripcion_id,
            evento_id=payment.evento_id,
            monto=payment.monto,
            metodo_pago=payment.metodo_pago.value,
            fecha_pago=payment.fecha_pago,
            comprobante=payment.comprobante,
            observaciones=payment.observaciones,
            registrado_por_id=payment.registrado_por_id,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return payment_model_to_entity(model)

    async def list_payments_by_inscription(
        self, inscripcion_id: int
    ) -> List[PaymentEntity]:
        stmt = (
            select(PaymentModel)
            .where(PaymentModel.inscripcion_id == inscripcion_id)
            .order_by(PaymentModel.fecha_pago.asc(), PaymentModel.id.asc())
        )
        result = await self._session.execute(stmt)
        return [payment_model_to_entity(row) for row in result.scalars().all()]

    async def create_sales_credit(
        self, credit: SalesCreditEntity
    ) -> SalesCreditEntity:
        model = SalesCreditModel(
            inscripcion_id=credit.inscripcion_id,
            evento_id=credit.evento_id,
            actividad=credit.actividad,
            monto=credit.monto,
            porcentaje_cubierto=credit.porcentaje_cubierto,
            fecha_acreditacion=credit.fecha_acreditacion,
            observaciones=credit.observaciones,
            registrado_por_id=credit.registrado_por_id,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return sales_credit_model_to_entity(model)

    async def list_sales_credits_by_inscription(
        self, inscripcion_id: int
    ) -> List[SalesCreditEntity]:
        stmt = (
            select(SalesCreditModel)
            .where(SalesCreditModel.inscripcion_id == inscripcion_id)
            .order_by(
                SalesCreditModel.fecha_acreditacion.asc(),
                SalesCreditModel.id.asc(),
            )
        )
        result = await self._session.execute(stmt)
        return [
            sales_credit_model_to_entity(row) for row in result.scalars().all()
        ]

    async def create_offering_fund(
        self, fund: OfferingFundEntity
    ) -> OfferingFundEntity:
        model = OfferingFundModel(
            evento_id=fund.evento_id,
            origen=fund.origen,
            monto_total=fund.monto_total,
            fecha_ingreso=fund.fecha_ingreso,
            observaciones=fund.observaciones,
            registrado_por_id=fund.registrado_por_id,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return offering_fund_model_to_entity(model)

    async def get_offering_fund_by_id(
        self, fund_id: int
    ) -> Optional[OfferingFundEntity]:
        stmt = select(OfferingFundModel).where(OfferingFundModel.id == fund_id)
        result = await self._session.execute(stmt)
        model = result.scalar_one_or_none()
        return offering_fund_model_to_entity(model) if model else None

    async def create_offering_assignment(
        self, assignment: OfferingAssignmentEntity
    ) -> OfferingAssignmentEntity:
        model = OfferingAssignmentModel(
            evento_id=assignment.evento_id,
            inscripcion_id=assignment.inscripcion_id,
            offering_fund_id=assignment.offering_fund_id,
            monto=assignment.monto,
            motivo=assignment.motivo,
            fecha_asignacion=assignment.fecha_asignacion,
            asignado_por_id=assignment.asignado_por_id,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return offering_assignment_model_to_entity(model)

    async def list_offering_assignments_by_inscription(
        self, inscripcion_id: int
    ) -> List[OfferingAssignmentEntity]:
        stmt = (
            select(OfferingAssignmentModel)
            .where(OfferingAssignmentModel.inscripcion_id == inscripcion_id)
            .order_by(
                OfferingAssignmentModel.fecha_asignacion.asc(),
                OfferingAssignmentModel.id.asc(),
            )
        )
        result = await self._session.execute(stmt)
        return [
            offering_assignment_model_to_entity(row)
            for row in result.scalars().all()
        ]

    async def get_inscription_totals(
        self, inscripcion_id: int
    ) -> Tuple[Decimal, Decimal, Decimal]:
        payments_sum = (
            await self._session.execute(
                select(func.coalesce(func.sum(PaymentModel.monto), 0)).where(
                    PaymentModel.inscripcion_id == inscripcion_id
                )
            )
        ).scalar_one()

        sales_sum = (
            await self._session.execute(
                select(
                    func.coalesce(func.sum(SalesCreditModel.monto), 0)
                ).where(SalesCreditModel.inscripcion_id == inscripcion_id)
            )
        ).scalar_one()

        offerings_sum = (
            await self._session.execute(
                select(
                    func.coalesce(func.sum(OfferingAssignmentModel.monto), 0)
                ).where(OfferingAssignmentModel.inscripcion_id == inscripcion_id)
            )
        ).scalar_one()

        return (
            _to_decimal(payments_sum),
            _to_decimal(sales_sum),
            _to_decimal(offerings_sum),
        )

    async def get_event_offering_pool_balances(
        self, evento_id: int, *, lock_for_update: bool = False
    ) -> Tuple[Decimal, Decimal]:
        # Acquire row-level lock on the event row on PostgreSQL to prevent
        # concurrent oversubscription of the event's offering pool.
        if lock_for_update:
            bind = self._session.get_bind()
            dialect_name = bind.dialect.name if bind is not None else ""
            if dialect_name != "sqlite":
                await self._session.execute(
                    select(EventModel.id)
                    .where(EventModel.id == evento_id)
                    .with_for_update()
                )

        total_pozo = (
            await self._session.execute(
                select(
                    func.coalesce(func.sum(OfferingFundModel.monto_total), 0)
                ).where(OfferingFundModel.evento_id == evento_id)
            )
        ).scalar_one()

        total_asignado = (
            await self._session.execute(
                select(
                    func.coalesce(func.sum(OfferingAssignmentModel.monto), 0)
                ).where(OfferingAssignmentModel.evento_id == evento_id)
            )
        ).scalar_one()

        return _to_decimal(total_pozo), _to_decimal(total_asignado)

    async def get_event_financial_aggregates(
        self, evento_id: int
    ) -> Dict[str, Any]:
        # 1. Total inscriptions & total assigned budget for the event
        enrollment_row = (
            await self._session.execute(
                select(
                    func.count(EnrollmentModel.id),
                    func.coalesce(func.sum(EnrollmentModel.tarifa_asignada), 0),
                ).where(EnrollmentModel.evento_id == evento_id)
            )
        ).one()
        total_inscriptos = int(enrollment_row[0] or 0)
        presupuesto_total = _to_decimal(enrollment_row[1])

        # 2. Payment status distribution
        status_rows = (
            await self._session.execute(
                select(
                    EnrollmentModel.estado_pago,
                    func.count(EnrollmentModel.id),
                )
                .where(EnrollmentModel.evento_id == evento_id)
                .group_by(EnrollmentModel.estado_pago)
            )
        ).all()
        distribucion_estados: Dict[str, int] = {
            EstadoPago.COMPLETAMENTE_PAGO.value: 0,
            EstadoPago.PARCIALMENTE_PAGO.value: 0,
            EstadoPago.SIN_SALDO_A_FAVOR.value: 0,
        }
        for estado, count in status_rows:
            distribucion_estados[estado] = int(count)

        # 3. Direct payments split by EFECTIVO vs TRANSFERENCIA
        payment_row = (
            await self._session.execute(
                select(
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    PaymentModel.metodo_pago
                                    == MetodoPago.EFECTIVO.value,
                                    PaymentModel.monto,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    PaymentModel.metodo_pago
                                    == MetodoPago.TRANSFERENCIA.value,
                                    PaymentModel.monto,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                ).where(PaymentModel.evento_id == evento_id)
            )
        ).one()
        total_efectivo = _to_decimal(payment_row[0])
        total_transferencias = _to_decimal(payment_row[1])

        # 4. Self-financing sales credits
        total_ventas = _to_decimal(
            (
                await self._session.execute(
                    select(
                        func.coalesce(func.sum(SalesCreditModel.monto), 0)
                    ).where(SalesCreditModel.evento_id == evento_id)
                )
            ).scalar_one()
        )

        # 5. Offering pool vs assigned offerings
        total_pozo, total_asignadas = await self.get_event_offering_pool_balances(
            evento_id, lock_for_update=False
        )

        # 6. Operational Expenses (Egresos) split by method and category
        expense_method_row = (
            await self._session.execute(
                select(
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    ExpenseTransactionModel.payment_method
                                    == MetodoPago.EFECTIVO.value,
                                    ExpenseTransactionModel.amount,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    ExpenseTransactionModel.payment_method
                                    == MetodoPago.TRANSFERENCIA.value,
                                    ExpenseTransactionModel.amount,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                ).where(ExpenseTransactionModel.event_id == evento_id)
            )
        ).one()
        egresos_efectivo = _to_decimal(expense_method_row[0])
        egresos_transferencia = _to_decimal(expense_method_row[1])
        total_egresos = quantize_money(egresos_efectivo + egresos_transferencia)

        expense_cat_rows = (
            await self._session.execute(
                select(
                    ExpenseTransactionModel.category,
                    func.coalesce(func.sum(ExpenseTransactionModel.amount), 0),
                )
                .where(ExpenseTransactionModel.event_id == evento_id)
                .group_by(ExpenseTransactionModel.category)
            )
        ).all()
        egresos_por_categoria: Dict[str, Decimal] = {
            cat.value: ZERO for cat in ExpenseCategory
        }
        for cat_name, cat_sum in expense_cat_rows:
            egresos_por_categoria[str(cat_name)] = _to_decimal(cat_sum)

        return {
            "total_inscriptos": total_inscriptos,
            "presupuesto_total_evento": presupuesto_total,
            "total_efectivo": total_efectivo,
            "total_transferencias": total_transferencias,
            "total_ventas_autogestion": total_ventas,
            "total_ofrendas_pozo": total_pozo,
            "total_ofrendas_asignadas": total_asignadas,
            "distribucion_estados": distribucion_estados,
            "total_egresos": total_egresos,
            "egresos_efectivo": egresos_efectivo,
            "egresos_transferencia": egresos_transferencia,
            "egresos_por_categoria": egresos_por_categoria,
        }

    async def create_expense(
        self, expense: ExpenseTransactionEntity
    ) -> ExpenseTransactionEntity:
        model = ExpenseTransactionModel(
            event_id=expense.event_id,
            amount=expense.amount,
            concept=expense.concept,
            category=expense.category.value,
            payment_method=expense.payment_method.value,
            date=expense.date,
            receipt_url=expense.receipt_url,
            created_by_id=expense.created_by_id,
        )
        self._session.add(model)
        await self._session.flush()
        await self._session.refresh(model)
        return expense_model_to_entity(model)

    async def list_expenses_by_event(
        self,
        evento_id: int,
        *,
        category: Optional[ExpenseCategory] = None,
    ) -> List[ExpenseTransactionEntity]:
        stmt = select(ExpenseTransactionModel).where(
            ExpenseTransactionModel.event_id == evento_id
        )
        if category is not None:
            stmt = stmt.where(
                ExpenseTransactionModel.category == category.value
            )
        stmt = stmt.order_by(
            ExpenseTransactionModel.date.desc(),
            ExpenseTransactionModel.id.desc(),
        )
        result = await self._session.execute(stmt)
        return [expense_model_to_entity(row) for row in result.scalars().all()]

    async def delete_expense(self, evento_id: int, expense_id: int) -> bool:
        stmt = select(ExpenseTransactionModel).where(
            ExpenseTransactionModel.event_id == evento_id,
            ExpenseTransactionModel.id == expense_id,
        )
        model = (await self._session.execute(stmt)).scalar_one_or_none()
        if model is None:
            return False
        await self._session.delete(model)
        await self._session.flush()
        return True

    async def list_event_pending_balances(
        self, evento_id: int
    ) -> List[Dict[str, Any]]:
        pay_sub = (
            select(
                PaymentModel.inscripcion_id.label("insc_id"),
                func.coalesce(func.sum(PaymentModel.monto), 0).label("pay_sum"),
            )
            .where(PaymentModel.evento_id == evento_id)
            .group_by(PaymentModel.inscripcion_id)
            .subquery()
        )
        sales_sub = (
            select(
                SalesCreditModel.inscripcion_id.label("insc_id"),
                func.coalesce(func.sum(SalesCreditModel.monto), 0).label(
                    "sales_sum"
                ),
            )
            .where(SalesCreditModel.evento_id == evento_id)
            .group_by(SalesCreditModel.inscripcion_id)
            .subquery()
        )
        off_sub = (
            select(
                OfferingAssignmentModel.inscripcion_id.label("insc_id"),
                func.coalesce(func.sum(OfferingAssignmentModel.monto), 0).label(
                    "off_sum"
                ),
            )
            .where(OfferingAssignmentModel.evento_id == evento_id)
            .group_by(OfferingAssignmentModel.inscripcion_id)
            .subquery()
        )

        stmt = (
            select(
                EnrollmentModel.id,
                EnrollmentModel.persona_id,
                PersonModel.nombre_completo,
                PersonModel.dni,
                EnrollmentModel.rol_evento,
                EnrollmentModel.estado_pago,
                EnrollmentModel.tarifa_asignada,
                func.coalesce(pay_sub.c.pay_sum, 0),
                func.coalesce(sales_sub.c.sales_sum, 0),
                func.coalesce(off_sub.c.off_sum, 0),
            )
            .join(PersonModel, EnrollmentModel.persona_id == PersonModel.id)
            .outerjoin(pay_sub, pay_sub.c.insc_id == EnrollmentModel.id)
            .outerjoin(sales_sub, sales_sub.c.insc_id == EnrollmentModel.id)
            .outerjoin(off_sub, off_sub.c.insc_id == EnrollmentModel.id)
            .where(EnrollmentModel.evento_id == evento_id)
            .order_by(PersonModel.nombre_completo.asc())
        )
        rows = (await self._session.execute(stmt)).all()
        results: List[Dict[str, Any]] = []
        for row in rows:
            results.append(
                {
                    "inscripcion_id": row[0],
                    "persona_id": row[1],
                    "nombre_completo": row[2],
                    "dni": row[3],
                    "rol_evento": row[4],
                    "estado_pago": row[5],
                    "tarifa_asignada": _to_decimal(row[6]),
                    "total_pagos_directos": _to_decimal(row[7]),
                    "total_credito_ventas": _to_decimal(row[8]),
                    "total_subsidio_ofrendas": _to_decimal(row[9]),
                }
            )
        return results
