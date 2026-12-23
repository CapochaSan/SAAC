import io
from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.dependencies import (
    assert_event_access_roles,
    get_current_user,
    get_financial_service,
)
from app.core.database import get_db_session
from app.core.exceptions import EntityNotFoundError
from app.core.permissions import FINANCIAL_ADMIN_ROLES, FINANCIAL_STATEMENT_ROLES
from app.domain.entities import UserEntity
from app.domain.enums import ExpenseCategory
from app.models.financial import EventInstallmentPlanModel
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    PaymentModel,
    UserModel,
)
from app.schemas.financial import (
    AccountStatementResponse,
    EventFinancialSummaryResponse,
    ExpenseCreate,
    ExpenseListResponse,
    ExpenseResponse,
    InstallmentPlanCreate,
    InstallmentPlanResponse,
    InstallmentStatusItemResponse,
    OfferingAssignCreate,
    OfferingAssignmentResponse,
    OfferingFundCreate,
    OfferingFundResponse,
    PaymentCreate,
    PaymentResponse,
    PendingBalanceItemResponse,
    PendingBalancesResponse,
    SalesCreditCreate,
    SalesCreditResponse,
    TariffOverrideRequest,
    TariffOverrideResponse,
)
from app.services.financial_service import FinancialService
from app.services.report_exporter import render_payment_receipt_pdf

router = APIRouter(tags=["Módulo Financiero"])


@router.post(
    "/payments",
    response_model=PaymentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar cobranza directa (Efectivo / Transferencia)",
)
async def create_payment(
    payload: PaymentCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> PaymentResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        inscription_id=payload.inscripcion_id,
        resource_name="gestión financiera",
    )
    created = await financial_service.register_payment(
        payload, actor_user_id=current_user.id
    )
    if payload.cuota_id is not None or payload.concepto is not None:
        concepto_clean = payload.concepto.strip()[:120] if payload.concepto else None
        await session.execute(
            update(PaymentModel)
            .where(PaymentModel.id == created.id)
            .values(cuota_id=payload.cuota_id, concepto=concepto_clean)
        )
        await session.commit()
    resp = PaymentResponse.model_validate(created)
    resp.cuota_id = payload.cuota_id
    resp.concepto = payload.concepto.strip()[:120] if payload.concepto else None
    return resp


@router.post(
    "/sales-credits",
    response_model=SalesCreditResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Acreditar montos por actividades de autogestión (pizzas, locro, etc.)",
)
async def create_sales_credit(
    payload: SalesCreditCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> SalesCreditResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        inscription_id=payload.inscripcion_id,
        resource_name="gestión financiera",
    )
    created = await financial_service.register_sales_credit(
        payload, actor_user_id=current_user.id
    )
    return SalesCreditResponse.model_validate(created)


@router.post(
    "/offerings/funds",
    response_model=OfferingFundResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar ingreso de fondos al pozo de ofrendas del evento",
)
async def create_offering_fund(
    payload: OfferingFundCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> OfferingFundResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=payload.evento_id,
        resource_name="gestión financiera",
    )
    created = await financial_service.register_offering_fund(
        payload, actor_user_id=current_user.id
    )
    return OfferingFundResponse.model_validate(created)


@router.post(
    "/offerings/assign",
    response_model=OfferingAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Asignar fondos del pozo de ofrendas a un participante (becas)",
)
async def assign_offering(
    payload: OfferingAssignCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> OfferingAssignmentResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        inscription_id=payload.inscripcion_id,
        resource_name="gestión financiera",
    )
    created = await financial_service.assign_offering(
        payload, actor_user_id=current_user.id
    )
    return OfferingAssignmentResponse.model_validate(created)


@router.patch(
    "/inscriptions/{inscription_id}/tariff",
    response_model=TariffOverrideResponse,
    status_code=status.HTTP_200_OK,
    summary="Sobreescritura manual auditada de tarifa asignada (motivo obligatorio)",
)
async def override_inscription_tariff(
    inscription_id: int,
    payload: TariffOverrideRequest,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> TariffOverrideResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        inscription_id=inscription_id,
        resource_name="gestión financiera",
    )
    updated = await financial_service.override_inscription_tariff(
        inscription_id, payload, actor_user_id=current_user.id
    )
    assert updated.id is not None
    return TariffOverrideResponse(
        inscripcion_id=updated.id,
        tarifa_asignada=updated.tarifa_asignada,
        tarifa_override_motivo=updated.tarifa_override_motivo or "",
        tarifa_override_por_id=updated.tarifa_override_por_id,
        tarifa_override_at=updated.tarifa_override_at,
        estado_pago=updated.estado_pago,
    )


@router.get(
    "/events/{event_id}/financial-summary",
    response_model=EventFinancialSummaryResponse,
    summary="Dashboard consolidado gerencial financiero del evento",
)
async def get_event_financial_summary(
    event_id: int,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> EventFinancialSummaryResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="resumen financiero del evento",
    )
    summary = await financial_service.get_event_financial_summary(event_id)
    return EventFinancialSummaryResponse.model_validate(summary)


@router.get(
    "/inscriptions/{inscription_id}/statement",
    response_model=AccountStatementResponse,
    summary="Estado de cuenta corriente individual con historial de movimientos",
)
async def get_inscription_statement(
    inscription_id: int,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> AccountStatementResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_STATEMENT_ROLES,
        inscription_id=inscription_id,
        resource_name="cuentas corrientes",
    )
    statement = await financial_service.get_inscription_statement(inscription_id)
    return AccountStatementResponse.model_validate(statement)


@router.post(
    "/events/{event_id}/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar un egreso / gasto operativo del campamento",
)
async def create_event_expense(
    event_id: int,
    payload: ExpenseCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ExpenseResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="gestión de egresos",
    )
    created = await financial_service.register_expense(
        event_id, payload, actor_user_id=current_user.id
    )
    return ExpenseResponse.model_validate(created)


@router.get(
    "/events/{event_id}/expenses",
    response_model=ExpenseListResponse,
    summary="Listar egresos del campamento con filtro opcional por categoría",
)
async def list_event_expenses(
    event_id: int,
    category: Optional[ExpenseCategory] = Query(
        default=None,
        description="Filtrar por categoría: TRANSPORTE, ALIMENTACION, PREDIO, MATERIALES u OTROS.",
    ),
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> ExpenseListResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="listado de egresos",
    )
    items, total, desglose = await financial_service.list_expenses(
        event_id, category=category
    )
    return ExpenseListResponse(
        evento_id=event_id,
        total_count=len(items),
        total_egresos=total,
        desglose_por_categoria=desglose,
        items=[ExpenseResponse.model_validate(item) for item in items],
    )


@router.delete(
    "/events/{event_id}/expenses/{expense_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar un egreso operativo del campamento",
)
async def delete_event_expense(
    event_id: int,
    expense_id: int,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="eliminación de egresos",
    )
    await financial_service.delete_expense(event_id, expense_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/events/{event_id}/pending-balances",
    response_model=PendingBalancesResponse,
    summary="Listado accionable de participantes con saldo pendiente (PARCIALMENTE_PAGO y SIN_SALDO_A_FAVOR)",
)
async def list_event_pending_balances(
    event_id: int,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> PendingBalancesResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="saldos pendientes del evento",
    )
    items, total_deuda = await financial_service.get_pending_balances(event_id)
    return PendingBalancesResponse(
        evento_id=event_id,
        total_pendientes=len(items),
        total_deuda_acumulada=total_deuda,
        items=[PendingBalanceItemResponse.model_validate(item) for item in items],
    )


@router.get(
    "/events/{event_id}/installment-plans",
    response_model=List[InstallmentPlanResponse],
    summary="Listar plan de cuotas opcional del campamento",
)
async def list_installment_plans(
    event_id: int,
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> List[InstallmentPlanResponse]:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_STATEMENT_ROLES,
        event_id=event_id,
        resource_name="plan de cuotas",
    )
    rows = (
        await session.execute(
            select(EventInstallmentPlanModel)
            .where(EventInstallmentPlanModel.evento_id == event_id)
            .order_by(
                EventInstallmentPlanModel.orden.asc(),
                EventInstallmentPlanModel.fecha_vencimiento.asc(),
            )
        )
    ).scalars().all()
    return [InstallmentPlanResponse.model_validate(r) for r in rows]


@router.post(
    "/events/{event_id}/installment-plans",
    response_model=InstallmentPlanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Agregar una cuota al plan del campamento",
)
async def create_installment_plan(
    event_id: int,
    payload: InstallmentPlanCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> InstallmentPlanResponse:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="configuración de cuotas",
    )
    row = EventInstallmentPlanModel(
        evento_id=event_id,
        nombre=payload.nombre.strip(),
        monto=payload.monto,
        fecha_vencimiento=payload.fecha_vencimiento,
        orden=payload.orden,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return InstallmentPlanResponse.model_validate(row)


@router.delete(
    "/events/{event_id}/installment-plans/{plan_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar una cuota del plan del campamento",
)
async def delete_installment_plan(
    event_id: int,
    plan_id: int,
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> Response:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_ADMIN_ROLES,
        event_id=event_id,
        resource_name="configuración de cuotas",
    )
    await session.execute(
        delete(EventInstallmentPlanModel).where(
            EventInstallmentPlanModel.id == plan_id,
            EventInstallmentPlanModel.evento_id == event_id,
        )
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/inscriptions/{inscription_id}/installment-status",
    response_model=List[InstallmentStatusItemResponse],
    summary="Estado de cuotas de un inscripto (Pagada / Parcial / Pendiente / Vencida)",
)
async def get_inscription_installment_status(
    inscription_id: int,
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> List[InstallmentStatusItemResponse]:
    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_STATEMENT_ROLES,
        inscription_id=inscription_id,
        resource_name="estado de cuotas",
    )
    statement = await financial_service.get_inscription_statement(inscription_id)
    plans = (
        await session.execute(
            select(EventInstallmentPlanModel)
            .where(EventInstallmentPlanModel.evento_id == statement.evento_id)
            .order_by(
                EventInstallmentPlanModel.orden.asc(),
                EventInstallmentPlanModel.fecha_vencimiento.asc(),
            )
        )
    ).scalars().all()

    if not plans:
        return []

    remaining_paid = Decimal(str(statement.total_acreditado or 0))
    today = date.today()
    result: List[InstallmentStatusItemResponse] = []
    for plan in plans:
        plan_monto = Decimal(str(plan.monto))
        pagado = min(plan_monto, max(Decimal("0.00"), remaining_paid))
        remaining_paid = max(Decimal("0.00"), remaining_paid - pagado)
        pendiente = max(Decimal("0.00"), plan_monto - pagado)

        if pendiente <= Decimal("0.00"):
            estado = "PAGADA"
        elif pagado > Decimal("0.00"):
            estado = "PARCIAL"
        elif plan.fecha_vencimiento < today:
            estado = "VENCIDA"
        else:
            estado = "PENDIENTE"

        result.append(
            InstallmentStatusItemResponse(
                id=plan.id,
                nombre=plan.nombre,
                monto=plan_monto,
                fecha_vencimiento=plan.fecha_vencimiento,
                orden=plan.orden,
                pagado=pagado,
                pendiente=pendiente,
                estado=estado,
            )
        )
    return result


@router.get(
    "/payments/{payment_id}/receipt",
    summary="Descargar comprobante / ticket digital de pago en PDF (A4 u 80mm)",
)
async def download_payment_receipt(
    payment_id: int,
    format: str = Query(default="a4", pattern="^(a4|80mm)$"),
    financial_service: FinancialService = Depends(get_financial_service),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(get_current_user),
) -> StreamingResponse:
    payment = (
        await session.execute(
            select(PaymentModel).where(PaymentModel.id == payment_id)
        )
    ).scalar_one_or_none()
    if payment is None:
        raise EntityNotFoundError(f"No se encontró el pago con id={payment_id}.")

    await assert_event_access_roles(
        session,
        current_user,
        FINANCIAL_STATEMENT_ROLES,
        inscription_id=payment.inscripcion_id,
        resource_name="comprobante de pago",
    )

    enr = (
        await session.execute(
            select(EnrollmentModel)
            .options(selectinload(EnrollmentModel.persona))
            .where(EnrollmentModel.id == payment.inscripcion_id)
        )
    ).scalar_one_or_none()
    event = (
        await session.execute(
            select(EventModel).where(EventModel.id == payment.evento_id)
        )
    ).scalar_one_or_none()

    registrado_por = "Tesorería SAAC"
    if payment.registrado_por_id:
        reg_user = (
            await session.execute(
                select(UserModel.nombre_completo).where(
                    UserModel.id == payment.registrado_por_id
                )
            )
        ).scalar_one_or_none()
        if reg_user:
            registrado_por = reg_user

    concepto = payment.concepto or ""
    if not concepto and payment.cuota_id:
        plan_name = (
            await session.execute(
                select(EventInstallmentPlanModel.nombre).where(
                    EventInstallmentPlanModel.id == payment.cuota_id
                )
            )
        ).scalar_one_or_none()
        if plan_name:
            concepto = plan_name
    if not concepto:
        concepto = payment.observaciones or "Pago a cuenta de campamento"

    statement = await financial_service.get_inscription_statement(payment.inscripcion_id)
    saldo_rest = max(Decimal("0.00"), Decimal(str(statement.saldo_faltante or 0)))

    receipt_number = f"REC-{payment.evento_id:02d}-{payment.id:05d}"
    fecha_str = payment.fecha_pago.strftime("%d/%m/%Y")
    if payment.created_at:
        fecha_str = f"{fecha_str} {payment.created_at.strftime('%H:%M')}"

    filename, media_type, content = render_payment_receipt_pdf(
        receipt_number=receipt_number,
        evento_nombre=event.nombre if event else f"Campamento #{payment.evento_id}",
        fecha_texto=fecha_str,
        persona_nombre=(
            enr.persona.nombre_completo if enr and enr.persona else "Participante"
        ),
        persona_dni=enr.persona.dni if enr and enr.persona else "-",
        concepto=concepto,
        monto_texto=f"$ {Decimal(str(payment.monto)):,.2f}",
        metodo_pago=payment.metodo_pago,
        registrado_por=registrado_por,
        saldo_restante_texto=f"$ {saldo_rest:,.2f}",
        ticket_format=format,
    )

    return StreamingResponse(
        io.BytesIO(content),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )
