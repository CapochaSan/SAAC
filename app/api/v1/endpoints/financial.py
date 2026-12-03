from fastapi import APIRouter, Depends, status

from app.api.dependencies import (
    get_financial_service,
    require_financial_admin,
    require_financial_statement,
)
from app.domain.entities import UserEntity
from app.schemas.financial import (
    AccountStatementResponse,
    EventFinancialSummaryResponse,
    OfferingAssignCreate,
    OfferingAssignmentResponse,
    OfferingFundCreate,
    OfferingFundResponse,
    PaymentCreate,
    PaymentResponse,
    SalesCreditCreate,
    SalesCreditResponse,
    TariffOverrideRequest,
    TariffOverrideResponse,
)
from app.services.financial_service import FinancialService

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
    current_user: UserEntity = Depends(require_financial_admin),
) -> PaymentResponse:
    created = await financial_service.register_payment(
        payload, actor_user_id=current_user.id
    )
    return PaymentResponse.model_validate(created)


@router.post(
    "/sales-credits",
    response_model=SalesCreditResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Acreditar montos por actividades de autogestión (pizzas, locro, etc.)",
)
async def create_sales_credit(
    payload: SalesCreditCreate,
    financial_service: FinancialService = Depends(get_financial_service),
    current_user: UserEntity = Depends(require_financial_admin),
) -> SalesCreditResponse:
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
    current_user: UserEntity = Depends(require_financial_admin),
) -> OfferingFundResponse:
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
    current_user: UserEntity = Depends(require_financial_admin),
) -> OfferingAssignmentResponse:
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
    current_user: UserEntity = Depends(require_financial_admin),
) -> TariffOverrideResponse:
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
    _: UserEntity = Depends(require_financial_admin),
) -> EventFinancialSummaryResponse:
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
    _: UserEntity = Depends(require_financial_statement),
) -> AccountStatementResponse:
    statement = await financial_service.get_inscription_statement(inscription_id)
    return AccountStatementResponse.model_validate(statement)
