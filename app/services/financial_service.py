from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Dict, List, Optional, Tuple

from app.core.exceptions import (
    BusinessRuleViolationError,
    EntityNotFoundError,
)
from app.domain.entities import (
    AccountStatementEntity,
    EnrollmentEntity,
    EventFinancialSummaryEntity,
    ExpenseTransactionEntity,
    FinancialMovementEntity,
    OfferingAssignmentEntity,
    OfferingFundEntity,
    PaymentEntity,
    SalesCreditEntity,
)
from app.domain.enums import (
    EstadoPago,
    ExpenseCategory,
    TipoMovimientoFinanciero,
)
from app.domain.financial_rules import (
    HUNDRED,
    ZERO,
    calculate_account_balance,
    calculate_sales_credit_percentage,
    classify_payment_status,
    quantize_money,
)
from app.domain.value_objects import MoneyAmount, PositiveMoneyAmount
from app.repositories.interfaces import (
    EnrollmentRepositoryInterface,
    EventRepositoryInterface,
    FinancialRepositoryInterface,
)
from app.schemas.financial import (
    ExpenseCreate,
    OfferingAssignCreate,
    OfferingFundCreate,
    PaymentCreate,
    SalesCreditCreate,
    TariffOverrideRequest,
)


class FinancialService:
    """Core financial business logic engine (ERS v1.0) for SAAC.

    Coordinates atomic ACID updates across payments, self-financing sales credits,
    offering pool allocations, audited tariff overrides, individual account
    statements, and consolidated event dashboards.
    """

    def __init__(
        self,
        financial_repository: FinancialRepositoryInterface,
        enrollment_repository: EnrollmentRepositoryInterface,
        event_repository: EventRepositoryInterface,
    ) -> None:
        self._financial_repo = financial_repository
        self._enrollment_repo = enrollment_repository
        self._event_repo = event_repository

    async def _get_inscription_or_raise(
        self, inscription_id: int
    ) -> EnrollmentEntity:
        enrollment = await self._enrollment_repo.get_by_id(inscription_id)
        if enrollment is None:
            raise EntityNotFoundError(
                f"No se encontró la inscripción con id={inscription_id}."
            )
        return enrollment

    async def _recalculate_and_sync_payment_status(
        self, inscription_id: int, tarifa_asignada: Decimal
    ) -> EstadoPago:
        """Recalculate individual balance and persist updated payment status atomically."""
        (
            pagos_directos,
            credito_ventas,
            subsidio_ofrendas,
        ) = await self._financial_repo.get_inscription_totals(inscription_id)

        new_status = classify_payment_status(
            tarifa_asignada=tarifa_asignada,
            pagos_directos=pagos_directos,
            credito_ventas=credito_ventas,
            subsidio_ofrendas=subsidio_ofrendas,
        )
        await self._enrollment_repo.update_payment_status(
            inscription_id, new_status
        )
        return new_status

    async def register_payment(
        self,
        data: PaymentCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> PaymentEntity:
        """Record a direct collection (Efectivo / Transferencia) and update status atomically."""
        validated_amount = PositiveMoneyAmount(data.monto).amount
        enrollment = await self._get_inscription_or_raise(data.inscripcion_id)
        assert enrollment.id is not None

        payment = PaymentEntity(
            inscripcion_id=enrollment.id,
            evento_id=enrollment.evento_id,
            monto=validated_amount,
            metodo_pago=data.metodo_pago,
            fecha_pago=data.fecha_pago,
            comprobante=data.comprobante.strip() if data.comprobante else None,
            observaciones=(
                data.observaciones.strip() if data.observaciones else None
            ),
            registrado_por_id=actor_user_id,
        )
        created = await self._financial_repo.create_payment(payment)
        await self._recalculate_and_sync_payment_status(
            enrollment.id, enrollment.tarifa_asignada
        )
        return created

    async def register_sales_credit(
        self,
        data: SalesCreditCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> SalesCreditEntity:
        """Credit self-financing sales (pizzas, locro, etc.) and auto-calculate coverage %."""
        validated_amount = PositiveMoneyAmount(data.monto).amount
        enrollment = await self._get_inscription_or_raise(data.inscripcion_id)
        assert enrollment.id is not None

        event = await self._event_repo.get_by_id(enrollment.evento_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={enrollment.evento_id}."
            )

        # Calculate percentage covered relative to the participant's assigned tariff
        # (falling back to event costo_base if the participant has $0 tariff).
        reference_cost = (
            enrollment.tarifa_asignada
            if enrollment.tarifa_asignada > ZERO
            else event.costo_base
        )
        porcentaje_cubierto = calculate_sales_credit_percentage(
            monto_credito=validated_amount,
            costo_referencia_campamento=reference_cost,
        )

        credit = SalesCreditEntity(
            inscripcion_id=enrollment.id,
            evento_id=enrollment.evento_id,
            actividad=data.actividad.strip(),
            monto=validated_amount,
            porcentaje_cubierto=porcentaje_cubierto,
            fecha_acreditacion=data.fecha_acreditacion,
            observaciones=(
                data.observaciones.strip() if data.observaciones else None
            ),
            registrado_por_id=actor_user_id,
        )
        created = await self._financial_repo.create_sales_credit(credit)
        await self._recalculate_and_sync_payment_status(
            enrollment.id, enrollment.tarifa_asignada
        )
        return created

    async def register_offering_fund(
        self,
        data: OfferingFundCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> OfferingFundEntity:
        """Deposit incoming offerings/donations into an event's offering pool."""
        validated_amount = PositiveMoneyAmount(data.monto_total).amount
        event = await self._event_repo.get_by_id(data.evento_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={data.evento_id}."
            )

        fund = OfferingFundEntity(
            evento_id=data.evento_id,
            origen=data.origen.strip(),
            monto_total=validated_amount,
            fecha_ingreso=data.fecha_ingreso,
            observaciones=(
                data.observaciones.strip() if data.observaciones else None
            ),
            registrado_por_id=actor_user_id,
        )
        return await self._financial_repo.create_offering_fund(fund)

    async def assign_offering(
        self,
        data: OfferingAssignCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> OfferingAssignmentEntity:
        """Assign scholarship funds from the event's offering pool atomically (ACID)."""
        validated_amount = PositiveMoneyAmount(data.monto).amount
        enrollment = await self._get_inscription_or_raise(data.inscripcion_id)
        assert enrollment.id is not None

        if data.offering_fund_id is not None:
            fund = await self._financial_repo.get_offering_fund_by_id(
                data.offering_fund_id
            )
            if fund is None or fund.evento_id != enrollment.evento_id:
                raise EntityNotFoundError(
                    f"No se encontró el fondo de ofrenda id={data.offering_fund_id} "
                    f"para el evento id={enrollment.evento_id}."
                )

        # Lock event row (PostgreSQL FOR UPDATE) to guarantee ACID pool consistency
        (
            total_pozo,
            total_asignado,
        ) = await self._financial_repo.get_event_offering_pool_balances(
            enrollment.evento_id, lock_for_update=True
        )
        disponible = quantize_money(total_pozo - total_asignado)
        if validated_amount > disponible:
            raise BusinessRuleViolationError(
                f"Fondos insuficientes en el pozo de ofrendas del evento. "
                f"Disponible: ${disponible}, solicitado: ${validated_amount}."
            )

        assignment = OfferingAssignmentEntity(
            evento_id=enrollment.evento_id,
            inscripcion_id=enrollment.id,
            offering_fund_id=data.offering_fund_id,
            monto=validated_amount,
            motivo=data.motivo.strip(),
            fecha_asignacion=data.fecha_asignacion,
            asignado_por_id=actor_user_id,
        )
        created = await self._financial_repo.create_offering_assignment(
            assignment
        )
        await self._recalculate_and_sync_payment_status(
            enrollment.id, enrollment.tarifa_asignada
        )
        return created

    async def override_inscription_tariff(
        self,
        inscription_id: int,
        data: TariffOverrideRequest,
        *,
        actor_user_id: Optional[int] = None,
    ) -> EnrollmentEntity:
        """Audited manual tariff override requiring a mandatory non-empty reason."""
        motivo = (data.motivo or "").strip()
        if not motivo:
            raise BusinessRuleViolationError(
                "El motivo es obligatorio al realizar una sobreescritura manual de tarifa."
            )

        nueva_tarifa = MoneyAmount(data.nueva_tarifa).amount
        enrollment = await self._get_inscription_or_raise(inscription_id)
        assert enrollment.id is not None

        (
            pagos_directos,
            credito_ventas,
            subsidio_ofrendas,
        ) = await self._financial_repo.get_inscription_totals(enrollment.id)

        new_status = classify_payment_status(
            tarifa_asignada=nueva_tarifa,
            pagos_directos=pagos_directos,
            credito_ventas=credito_ventas,
            subsidio_ofrendas=subsidio_ofrendas,
        )
        return await self._enrollment_repo.update_tariff_override(
            enrollment.id,
            tarifa_asignada=nueva_tarifa,
            motivo=motivo,
            override_por_id=actor_user_id,
            override_at=datetime.now(timezone.utc),
            estado_pago=new_status,
        )

    async def get_inscription_statement(
        self, inscription_id: int
    ) -> AccountStatementEntity:
        """Build the detailed individual account statement (Cuenta Corriente)."""
        enrollment = await self._get_inscription_or_raise(inscription_id)
        assert enrollment.id is not None

        payments = await self._financial_repo.list_payments_by_inscription(
            enrollment.id
        )
        sales_credits = (
            await self._financial_repo.list_sales_credits_by_inscription(
                enrollment.id
            )
        )
        offerings = (
            await self._financial_repo.list_offering_assignments_by_inscription(
                enrollment.id
            )
        )

        total_pagos = quantize_money(
            sum((p.monto for p in payments), ZERO)
        )
        total_ventas = quantize_money(
            sum((c.monto for c in sales_credits), ZERO)
        )
        total_ofrendas = quantize_money(
            sum((o.monto for o in offerings), ZERO)
        )

        (
            total_acreditado,
            saldo_faltante,
            porcentaje_cubierto,
            estado_pago,
        ) = calculate_account_balance(
            tarifa_asignada=enrollment.tarifa_asignada,
            pagos_directos=total_pagos,
            credito_ventas=total_ventas,
            subsidio_ofrendas=total_ofrendas,
        )

        movimientos: List[FinancialMovementEntity] = []
        for p in payments:
            assert p.id is not None
            movimientos.append(
                FinancialMovementEntity(
                    tipo=TipoMovimientoFinanciero.PAGO_DIRECTO,
                    movimiento_id=p.id,
                    fecha=p.fecha_pago,
                    monto=p.monto,
                    descripcion=(
                        p.observaciones
                        or f"Pago directo ({p.metodo_pago.value})"
                    ),
                    metodo_pago=p.metodo_pago,
                    comprobante=p.comprobante,
                    created_at=p.created_at,
                )
            )
        for c in sales_credits:
            assert c.id is not None
            movimientos.append(
                FinancialMovementEntity(
                    tipo=TipoMovimientoFinanciero.CREDITO_VENTA,
                    movimiento_id=c.id,
                    fecha=c.fecha_acreditacion,
                    monto=c.monto,
                    descripcion=f"Autogestión: {c.actividad}",
                    porcentaje_cubierto=c.porcentaje_cubierto,
                    created_at=c.created_at,
                )
            )
        for o in offerings:
            assert o.id is not None
            movimientos.append(
                FinancialMovementEntity(
                    tipo=TipoMovimientoFinanciero.SUBSIDIO_OFRENDA,
                    movimiento_id=o.id,
                    fecha=o.fecha_asignacion,
                    monto=o.monto,
                    descripcion=f"Subsidio de ofrenda: {o.motivo}",
                    created_at=o.created_at,
                )
            )

        movimientos.sort(
            key=lambda m: (
                m.fecha,
                m.created_at or datetime.min.replace(tzinfo=timezone.utc),
                m.movimiento_id,
            )
        )

        persona_nombre = (
            enrollment.persona.nombre_completo
            if enrollment.persona is not None
            else ""
        )
        persona_dni = (
            enrollment.persona.dni if enrollment.persona is not None else ""
        )

        return AccountStatementEntity(
            inscripcion_id=enrollment.id,
            evento_id=enrollment.evento_id,
            persona_id=enrollment.persona_id,
            persona_nombre=persona_nombre,
            persona_dni=persona_dni,
            rol_evento=enrollment.rol_evento,
            tarifa_asignada=enrollment.tarifa_asignada,
            tarifa_override_motivo=enrollment.tarifa_override_motivo,
            total_pagos_directos=total_pagos,
            total_credito_ventas=total_ventas,
            total_subsidio_ofrendas=total_ofrendas,
            total_acreditado=total_acreditado,
            saldo_faltante=saldo_faltante,
            porcentaje_cubierto=porcentaje_cubierto,
            estado_pago=estado_pago,
            movimientos=movimientos,
        )

    async def get_event_financial_summary(
        self, event_id: int
    ) -> EventFinancialSummaryEntity:
        """Build the consolidated managerial financial dashboard for an Event."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        assert event.id is not None

        agg = await self._financial_repo.get_event_financial_aggregates(event.id)

        presupuesto_total: Decimal = agg["presupuesto_total_evento"]
        total_efectivo: Decimal = agg["total_efectivo"]
        total_transferencias: Decimal = agg["total_transferencias"]
        total_pagos_directos = quantize_money(
            total_efectivo + total_transferencias
        )
        total_ventas: Decimal = agg["total_ventas_autogestion"]
        total_ofrendas_pozo: Decimal = agg["total_ofrendas_pozo"]
        total_ofrendas_asignadas: Decimal = agg["total_ofrendas_asignadas"]
        total_ofrendas_sin_asignar = quantize_money(
            total_ofrendas_pozo - total_ofrendas_asignadas
        )
        total_recaudado_imputado = quantize_money(
            total_pagos_directos + total_ventas + total_ofrendas_asignadas
        )
        total_ingresos = quantize_money(
            total_pagos_directos + total_ventas + total_ofrendas_pozo
        )
        total_egresos: Decimal = agg.get("total_egresos", ZERO)
        egresos_efectivo: Decimal = agg.get("egresos_efectivo", ZERO)
        egresos_transferencia: Decimal = agg.get("egresos_transferencia", ZERO)
        egresos_por_categoria: Dict[str, Decimal] = agg.get(
            "egresos_por_categoria", {}
        )
        balance_neto_caja = quantize_money(total_pagos_directos - total_egresos)

        saldo_pendiente_global = quantize_money(
            max(ZERO, presupuesto_total - total_recaudado_imputado)
        )

        if presupuesto_total > ZERO:
            porcentaje_ejecucion = quantize_money(
                (total_recaudado_imputado / presupuesto_total) * HUNDRED
            )
        else:
            porcentaje_ejecucion = (
                HUNDRED if total_recaudado_imputado > ZERO else ZERO
            )

        return EventFinancialSummaryEntity(
            evento_id=event.id,
            evento_nombre=event.nombre,
            costo_base=event.costo_base,
            total_inscriptos=agg["total_inscriptos"],
            presupuesto_total_evento=presupuesto_total,
            total_efectivo=total_efectivo,
            total_transferencias=total_transferencias,
            total_pagos_directos=total_pagos_directos,
            total_ventas_autogestion=total_ventas,
            total_ofrendas_pozo=total_ofrendas_pozo,
            total_ofrendas_asignadas=total_ofrendas_asignadas,
            total_ofrendas_sin_asignar=total_ofrendas_sin_asignar,
            total_recaudado_imputado=total_recaudado_imputado,
            saldo_pendiente_global=saldo_pendiente_global,
            porcentaje_ejecucion_presupuesto=porcentaje_ejecucion,
            distribucion_estados=agg["distribucion_estados"],
            total_ingresos=total_ingresos,
            total_egresos=total_egresos,
            balance_neto_caja=balance_neto_caja,
            egresos_efectivo=egresos_efectivo,
            egresos_transferencia=egresos_transferencia,
            egresos_por_categoria=egresos_por_categoria,
        )

    async def register_expense(
        self,
        event_id: int,
        data: ExpenseCreate,
        *,
        actor_user_id: Optional[int] = None,
    ) -> ExpenseTransactionEntity:
        """Record an operational camp expense (Egreso)."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        validated_amount = PositiveMoneyAmount(data.amount).amount
        entity = ExpenseTransactionEntity(
            event_id=event_id,
            amount=validated_amount,
            concept=data.concept.strip(),
            category=data.category,
            payment_method=data.payment_method,
            date=data.date,
            receipt_url=data.receipt_url.strip() if data.receipt_url else None,
            created_by_id=actor_user_id,
        )
        return await self._financial_repo.create_expense(entity)

    async def list_expenses(
        self,
        event_id: int,
        *,
        category: Optional[ExpenseCategory] = None,
    ) -> Tuple[List[ExpenseTransactionEntity], Decimal, Dict[str, Decimal]]:
        """List camp expenses with optional category filter plus totals & breakdown."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )
        items = await self._financial_repo.list_expenses_by_event(
            event_id, category=category
        )
        desglose: Dict[str, Decimal] = {cat.value: ZERO for cat in ExpenseCategory}
        total = ZERO
        for item in items:
            total = quantize_money(total + item.amount)
            desglose[item.category.value] = quantize_money(
                desglose[item.category.value] + item.amount
            )
        return items, total, desglose

    async def delete_expense(self, event_id: int, expense_id: int) -> None:
        """Delete an operational expense from an Event."""
        deleted = await self._financial_repo.delete_expense(
            event_id, expense_id
        )
        if not deleted:
            raise EntityNotFoundError(
                f"No se encontró el egreso id={expense_id} en el evento id={event_id}."
            )

    async def get_pending_balances(
        self, event_id: int
    ) -> Tuple[List[Dict[str, object]], Decimal]:
        """Return participants with unpaid camp balances sorted by highest remaining debt."""
        event = await self._event_repo.get_by_id(event_id)
        if event is None:
            raise EntityNotFoundError(
                f"No se encontró el evento con id={event_id}."
            )

        rows = await self._financial_repo.list_event_pending_balances(event_id)
        pending_items: List[Dict[str, object]] = []
        total_deuda = ZERO

        for r in rows:
            (
                total_acreditado,
                saldo_faltante,
                porcentaje_cubierto,
                estado_calculado,
            ) = calculate_account_balance(
                tarifa_asignada=r["tarifa_asignada"],
                pagos_directos=r["total_pagos_directos"],
                credito_ventas=r["total_credito_ventas"],
                subsidio_ofrendas=r["total_subsidio_ofrendas"],
            )
            if saldo_faltante > ZERO:
                total_deuda = quantize_money(total_deuda + saldo_faltante)
                pending_items.append(
                    {
                        "inscripcion_id": r["inscripcion_id"],
                        "persona_id": r["persona_id"],
                        "nombre_completo": r["nombre_completo"],
                        "dni": r["dni"],
                        "rol_evento": r["rol_evento"],
                        "estado_pago": estado_calculado,
                        "tarifa_asignada": r["tarifa_asignada"],
                        "total_pagos_directos": r["total_pagos_directos"],
                        "total_credito_ventas": r["total_credito_ventas"],
                        "total_subsidio_ofrendas": r["total_subsidio_ofrendas"],
                        "total_acreditado": total_acreditado,
                        "saldo_faltante": saldo_faltante,
                        "porcentaje_cubierto": porcentaje_cubierto,
                    }
                )

        pending_items.sort(
            key=lambda item: (
                -item["saldo_faltante"],  # type: ignore[operator]
                str(item["nombre_completo"]).lower(),
            )
        )
        return pending_items, total_deuda
