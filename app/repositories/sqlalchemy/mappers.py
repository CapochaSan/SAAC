from __future__ import annotations

from decimal import Decimal
from typing import Optional

from app.domain.entities import (
    EnrollmentEntity,
    EventEntity,
    ExpenseTransactionEntity,
    GroupAssignmentEntity,
    MedicalRecordEntity,
    OfferingAssignmentEntity,
    OfferingFundEntity,
    PaymentEntity,
    PersonEntity,
    RoleEntity,
    SalesCreditEntity,
    TransportLogisticsEntity,
    UserEntity,
)
from app.domain.enums import (
    EstadoInscripcion,
    EstadoPago,
    EventStatus,
    ExpenseCategory,
    GrupoSanguineo,
    MetodoPago,
    RolEvento,
    RoleName,
    Sexo,
    TipoGrupo,
)
from app.models.financial import ExpenseTransactionModel
from app.models.logistics import TransportLogisticsModel
from app.models.medical import MedicalRecordModel
from app.models.subgroups import GroupAssignmentModel
from app.repositories.sqlalchemy.models import (
    EnrollmentModel,
    EventModel,
    OfferingAssignmentModel,
    OfferingFundModel,
    PaymentModel,
    PersonModel,
    RoleModel,
    SalesCreditModel,
    UserModel,
)


def role_model_to_entity(model: RoleModel) -> RoleEntity:
    return RoleEntity(
        id=model.id,
        nombre=RoleName(model.nombre),
        descripcion=model.descripcion,
    )


def user_model_to_entity(model: UserModel) -> UserEntity:
    return UserEntity(
        id=model.id,
        username=model.username,
        email=model.email,
        nombre_completo=model.nombre_completo,
        hashed_password=model.hashed_password,
        activo=model.activo,
        is_external=bool(getattr(model, "is_external", False)),
        avatar_url=model.avatar_url,
        google_sub=model.google_sub,
        roles=[role_model_to_entity(role) for role in model.roles],
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def event_model_to_entity(
    model: EventModel, *, mi_rol: Optional[RoleName] = None
) -> EventEntity:
    raw_status = getattr(model, "status", None)
    resolved_status = EventStatus(
        raw_status
        if raw_status in {EventStatus.ACTIVE.value, EventStatus.ARCHIVED.value}
        else (
            EventStatus.ACTIVE.value
            if model.activo
            else EventStatus.ARCHIVED.value
        )
    )
    return EventEntity(
        id=model.id,
        nombre=model.nombre,
        anio=model.anio,
        costo_base=Decimal(model.costo_base),
        costo_profe=(
            Decimal(model.costo_profe)
            if model.costo_profe is not None
            else None
        ),
        ubicacion=model.ubicacion,
        ubicacion_url=getattr(model, "ubicacion_url", None),
        coordenadas=getattr(model, "coordenadas", None),
        es_general_iglesia=bool(getattr(model, "es_general_iglesia", True)),
        ministerio_id=getattr(model, "ministerio_id", None),
        ministerio_nombre=getattr(model, "ministerio_nombre", None),
        creado_por_id=model.creado_por_id,
        mi_rol=mi_rol,
        fecha_inicio=model.fecha_inicio,
        fecha_fin=model.fecha_fin,
        activo=model.activo,
        status=resolved_status,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def person_model_to_entity(model: PersonModel) -> PersonEntity:
    return PersonEntity(
        id=model.id,
        dni=model.dni,
        nombre_completo=model.nombre_completo,
        apellido=getattr(model, "apellido", None),
        nombre=getattr(model, "nombre", None),
        fecha_nacimiento=model.fecha_nacimiento,
        sexo=Sexo(model.sexo),
        direccion=model.direccion,
        tutor_nombre=model.tutor_nombre,
        tutor_telefono=model.tutor_telefono,
        telefono_personal=getattr(model, "telefono_personal", None),
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def enrollment_model_to_entity(
    model: EnrollmentModel, include_persona: bool = True
) -> EnrollmentEntity:
    persona_entity: Optional[PersonEntity] = None
    if include_persona and model.persona is not None:
        persona_entity = person_model_to_entity(model.persona)

    return EnrollmentEntity(
        id=model.id,
        evento_id=model.evento_id,
        persona_id=model.persona_id,
        rol_evento=RolEvento(model.rol_evento),
        estado_inscripcion=EstadoInscripcion(model.estado_inscripcion),
        estado_pago=EstadoPago(model.estado_pago),
        tarifa_asignada=Decimal(model.tarifa_asignada),
        tarifa_override_motivo=model.tarifa_override_motivo,
        tarifa_override_por_id=model.tarifa_override_por_id,
        tarifa_override_at=model.tarifa_override_at,
        va_colectivo_ida=model.va_colectivo_ida,
        va_colectivo_vuelta=model.va_colectivo_vuelta,
        obra_social=model.obra_social,
        grupo_sanguineo=(
            GrupoSanguineo(model.grupo_sanguineo)
            if model.grupo_sanguineo is not None
            else None
        ),
        alergias_condiciones=model.alergias_condiciones,
        restriccion_alimentaria=model.restriccion_alimentaria,
        created_at=model.created_at,
        updated_at=model.updated_at,
        persona=persona_entity,
    )


def payment_model_to_entity(model: PaymentModel) -> PaymentEntity:
    return PaymentEntity(
        id=model.id,
        inscripcion_id=model.inscripcion_id,
        evento_id=model.evento_id,
        monto=Decimal(model.monto),
        metodo_pago=MetodoPago(model.metodo_pago),
        fecha_pago=model.fecha_pago,
        comprobante=model.comprobante,
        observaciones=model.observaciones,
        registrado_por_id=model.registrado_por_id,
        created_at=model.created_at,
    )


def sales_credit_model_to_entity(model: SalesCreditModel) -> SalesCreditEntity:
    return SalesCreditEntity(
        id=model.id,
        inscripcion_id=model.inscripcion_id,
        evento_id=model.evento_id,
        actividad=model.actividad,
        monto=Decimal(model.monto),
        porcentaje_cubierto=Decimal(model.porcentaje_cubierto),
        fecha_acreditacion=model.fecha_acreditacion,
        observaciones=model.observaciones,
        registrado_por_id=model.registrado_por_id,
        created_at=model.created_at,
    )


def offering_fund_model_to_entity(
    model: OfferingFundModel,
) -> OfferingFundEntity:
    return OfferingFundEntity(
        id=model.id,
        evento_id=model.evento_id,
        origen=model.origen,
        monto_total=Decimal(model.monto_total),
        fecha_ingreso=model.fecha_ingreso,
        observaciones=model.observaciones,
        registrado_por_id=model.registrado_por_id,
        created_at=model.created_at,
    )


def offering_assignment_model_to_entity(
    model: OfferingAssignmentModel,
) -> OfferingAssignmentEntity:
    return OfferingAssignmentEntity(
        id=model.id,
        evento_id=model.evento_id,
        inscripcion_id=model.inscripcion_id,
        offering_fund_id=model.offering_fund_id,
        monto=Decimal(model.monto),
        motivo=model.motivo,
        fecha_asignacion=model.fecha_asignacion,
        asignado_por_id=model.asignado_por_id,
        created_at=model.created_at,
    )


def expense_model_to_entity(
    model: ExpenseTransactionModel,
) -> ExpenseTransactionEntity:
    return ExpenseTransactionEntity(
        id=model.id,
        event_id=model.event_id,
        amount=Decimal(model.amount),
        concept=model.concept,
        category=ExpenseCategory(model.category),
        payment_method=MetodoPago(model.payment_method),
        date=model.date,
        receipt_url=model.receipt_url,
        created_by_id=model.created_by_id,
        created_at=model.created_at,
    )


def medical_record_model_to_entity(
    model: MedicalRecordModel,
) -> MedicalRecordEntity:
    return MedicalRecordEntity(
        id=model.id,
        persona_id=model.persona_id,
        obra_social=model.obra_social,
        numero_afiliado=model.numero_afiliado,
        grupo_sanguineo=(
            GrupoSanguineo(model.grupo_sanguineo)
            if model.grupo_sanguineo is not None
            else None
        ),
        alergias=model.alergias,
        afecciones_cardiacas=model.afecciones_cardiacas,
        afecciones_asmaticas=model.afecciones_asmaticas,
        condiciones_aire_libre=model.condiciones_aire_libre,
        restricciones_alimentarias=model.restricciones_alimentarias,
        menu_especial=model.menu_especial,
        tutor_nombre=model.tutor_nombre,
        tutor_telefono_emergencia=model.tutor_telefono_emergencia,
        dni_dorso_url=model.dni_dorso_url,
        dni_reverso_url=model.dni_reverso_url,
        observaciones_medicas=model.observaciones_medicas,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def group_assignment_model_to_entity(
    model: GroupAssignmentModel,
) -> GroupAssignmentEntity:
    return GroupAssignmentEntity(
        id=model.id,
        evento_id=model.evento_id,
        inscripcion_id=model.inscripcion_id,
        tipo_grupo=TipoGrupo(model.tipo_grupo),
        nombre_grupo=model.nombre_grupo,
        color=getattr(model, "color", None),
        es_capitan=model.es_capitan,
        cupo_maximo=model.cupo_maximo,
        sexo_permitido=(
            Sexo(model.sexo_permitido)
            if model.sexo_permitido is not None
            else None
        ),
        profe_responsable_id=model.profe_responsable_id,
        notas=model.notas,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def transport_logistics_model_to_entity(
    model: TransportLogisticsModel,
) -> TransportLogisticsEntity:
    return TransportLogisticsEntity(
        id=model.id,
        inscripcion_id=model.inscripcion_id,
        evento_id=model.evento_id,
        viaja_ida=model.viaja_ida,
        viaja_vuelta=model.viaja_vuelta,
        check_in_ida=model.check_in_ida,
        check_in_vuelta=model.check_in_vuelta,
        observaciones=model.observaciones,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )
