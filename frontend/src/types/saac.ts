export type RoleName =
  | "Admin"
  | "Tesorero"
  | "Cocina"
  | "Profe"
  | "EncargadoPieza"
  | "Medico";

export type Sexo = "M" | "F" | "O";

export type RolEvento =
  | "Acampante"
  | "Profe"
  | "Cocina"
  | "Recreacion"
  | "Predicador"
  | "Niño"
  | "Tesorero"
  | "EncargadoPieza"
  | "Organizador";

export type EstadoPago =
  | "COMPLETAMENTE_PAGO"
  | "PARCIALMENTE_PAGO"
  | "SIN_SALDO_A_FAVOR"
  | "Pendiente"
  | "Parcial"
  | "Pagado"
  | "Becado"
  | "Cancelado";

export type EstadoInscripcion =
  | "Pendiente"
  | "Inscripción Completada"
  | "Cancelada";

export type MetodoPago = "EFECTIVO" | "TRANSFERENCIA";

export type TipoMovimientoFinanciero =
  | "PAGO_DIRECTO"
  | "CREDITO_VENTA"
  | "SUBSIDIO_OFRENDA";

export type TipoGrupo =
  | "EQUIPO_COMPETICION"
  | "HABITACION"
  | "DEVOCIONAL"
  | "CUADRANTE_SERVICIO";

export type GrupoSanguineo =
  | "A+"
  | "A-"
  | "B+"
  | "B-"
  | "AB+"
  | "AB-"
  | "O+"
  | "O-"
  | "Desconocido";

export type EventStatus = "ACTIVE" | "ARCHIVED";

export type ExpenseCategory =
  | "TRANSPORTE"
  | "ALIMENTACION"
  | "PREDIO"
  | "MATERIALES"
  | "OTROS";

export type AppSection =
  | "dashboard"
  | "campers"
  | "finance"
  | "subgroups"
  | "health"
  | "transport"
  | "schedule"
  | "reports"
  | "admin_users"
  | "event_settings"
  | "settings";

export interface RoleDTO {
  id: number;
  nombre: RoleName;
  descripcion?: string | null;
}

export interface UserDTO {
  id: number;
  username: string;
  email: string;
  nombre_completo: string;
  activo: boolean;
  is_external?: boolean;
  avatar_url?: string | null;
  roles: RoleDTO[];
  created_at?: string | null;
}

export interface TokenResponseDTO {
  access_token: string;
  token_type: string;
  expires_in: number;
  is_new_user?: boolean;
  user: UserDTO;
}

export interface RegisterRequestCodeResponseDTO {
  message: string;
  email: string;
  expires_in_minutes: number;
  delivery_mode: "smtp" | "fallback" | string;
  dev_code?: string | null;
}

export interface EventDTO {
  id: number;
  nombre: string;
  año: number;
  costo_base: string | number;
  costo_profe?: string | number | null;
  ubicacion?: string | null;
  ubicacion_url?: string | null;
  coordenadas?: string | null;
  es_general_iglesia?: boolean;
  ministerio_id?: string | null;
  ministerio_nombre?: string | null;
  creado_por_id?: number | null;
  mi_rol?: RoleName | null;
  fecha_inicio: string;
  fecha_fin: string;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  sami_agenda_event_id?: string | null;
  sincronizar_agenda_sami?: boolean;
  permitir_solapamiento_cronograma?: boolean;
  activo: boolean;
  status?: EventStatus;
}

export interface EventCollaboratorDTO {
  user_id: number;
  nombre_completo: string;
  email: string;
  avatar_url?: string | null;
  is_external?: boolean;
  rol: RoleName;
  es_creador: boolean;
  created_at?: string | null;
}

export type ExternalInviteVigencia = "24h" | "72h" | "7d";

export interface ExternalInviteDTO {
  id: number;
  token: string;
  event_id: number;
  email?: string | null;
  rol: RoleName;
  expires_at: string;
  used_at?: string | null;
  revoked: boolean;
  created_at?: string | null;
  invite_path: string;
}

export interface ExternalInvitePublicInfoDTO {
  valid: boolean;
  event_id: number;
  event_name: string;
  rol: RoleName;
  email?: string | null;
  expires_at: string;
}

export interface EventInvitationDTO {
  id: number;
  evento_id: number;
  email: string;
  rol: RoleName;
  estado: "PENDING" | "ACCEPTED" | "REVOKED" | string;
  created_at?: string | null;
  accepted_at?: string | null;
}

export interface EventCollaboratorsListDTO {
  evento_id: number;
  colaboradores: EventCollaboratorDTO[];
  invitaciones_pendientes: EventInvitationDTO[];
}

export interface TeamRenameResponseDTO {
  evento_id: number;
  nombre_anterior: string;
  nombre_nuevo: string;
  color?: string | null;
  integrantes_actualizados: number;
}

export interface PendingBalanceItemDTO {
  inscripcion_id: number;
  persona_id: number;
  nombre_completo: string;
  dni: string;
  rol_evento: RolEvento;
  estado_pago: EstadoPago;
  tarifa_asignada: string | number;
  total_pagos_directos: string | number;
  total_credito_ventas: string | number;
  total_subsidio_ofrendas: string | number;
  total_acreditado: string | number;
  saldo_faltante: string | number;
  porcentaje_cubierto: string | number;
}

export interface PendingBalancesDTO {
  evento_id: number;
  total_pendientes: number;
  total_deuda_acumulada: string | number;
  items: PendingBalanceItemDTO[];
}

export interface PersonDTO {
  id: number;
  dni: string;
  nombre_completo: string;
  apellido?: string | null;
  nombre?: string | null;
  fecha_nacimiento: string;
  sexo: Sexo;
  telefono?: string | null;
  direccion?: string | null;
  tutor_nombre?: string | null;
  tutor_telefono?: string | null;
}

export interface EnrollmentDTO {
  id: number;
  evento_id: number;
  persona_id: number;
  rol_evento: RolEvento;
  estado_inscripcion: EstadoInscripcion;
  estado_pago: EstadoPago;
  tarifa_asignada: string | number;
  tarifa_override_motivo?: string | null;
  va_colectivo_ida: boolean;
  va_colectivo_vuelta: boolean;
  obra_social?: string | null;
  grupo_sanguineo?: GrupoSanguineo | null;
  alergias_condiciones?: string | null;
  restriccion_alimentaria?: string | null;
  persona?: PersonDTO | null;
}

export interface EnrollmentListDTO {
  evento_id: number;
  total: number;
  items: EnrollmentDTO[];
}

export interface FinancialMovementDTO {
  tipo: TipoMovimientoFinanciero;
  movimiento_id: number;
  fecha: string;
  monto: string | number;
  descripcion: string;
  metodo_pago?: MetodoPago | null;
  comprobante?: string | null;
  porcentaje_cubierto?: string | number | null;
  created_at?: string | null;
}

export interface AccountStatementDTO {
  inscripcion_id: number;
  evento_id: number;
  persona_id: number;
  persona_nombre: string;
  persona_dni: string;
  rol_evento: RolEvento;
  tarifa_asignada: string | number;
  tarifa_override_motivo?: string | null;
  total_pagos_directos: string | number;
  total_credito_ventas: string | number;
  total_subsidio_ofrendas: string | number;
  total_acreditado: string | number;
  saldo_faltante: string | number;
  porcentaje_cubierto: string | number;
  estado_pago: EstadoPago;
  movimientos: FinancialMovementDTO[];
}

export interface EventFinancialSummaryDTO {
  evento_id: number;
  evento_nombre: string;
  costo_base: string | number;
  total_inscriptos: number;
  presupuesto_total_evento: string | number;
  total_efectivo: string | number;
  total_transferencias: string | number;
  total_pagos_directos: string | number;
  total_ventas_autogestion: string | number;
  total_ofrendas_pozo: string | number;
  total_ofrendas_asignadas: string | number;
  total_ofrendas_sin_asignar: string | number;
  total_recaudado_imputado: string | number;
  saldo_pendiente_global: string | number;
  porcentaje_ejecucion_presupuesto: string | number;
  distribucion_estados: Record<string, number>;
  total_ingresos?: string | number;
  total_egresos?: string | number;
  balance_neto_caja?: string | number;
  egresos_efectivo?: string | number;
  egresos_transferencia?: string | number;
  egresos_por_categoria?: Record<string, string | number>;
}

export interface ExpenseDTO {
  id: number;
  event_id: number;
  amount: string | number;
  concept: string;
  category: ExpenseCategory;
  payment_method: MetodoPago;
  date: string;
  receipt_url?: string | null;
  created_by_id?: number | null;
  created_at?: string | null;
}

export interface ExpenseListDTO {
  evento_id: number;
  total_count: number;
  total_egresos: string | number;
  desglose_por_categoria: Record<string, string | number>;
  items: ExpenseDTO[];
}

export interface MedicalRecordDTO {
  id: number;
  persona_id: number;
  obra_social?: string | null;
  numero_afiliado?: string | null;
  grupo_sanguineo?: GrupoSanguineo | null;
  alergias?: string | null;
  afecciones_cardiacas?: string | null;
  afecciones_asmaticas?: string | null;
  condiciones_aire_libre?: string | null;
  restricciones_alimentarias?: string | null;
  menu_especial?: string | null;
  tutor_nombre?: string | null;
  tutor_telefono_emergencia?: string | null;
  dni_dorso_url?: string | null;
  dni_reverso_url?: string | null;
  observaciones_medicas?: string | null;
}

export interface EventMedicalRecordItemDTO {
  inscripcion_id: number;
  evento_id: number;
  persona_id: number;
  dni: string;
  nombre_completo: string;
  fecha_nacimiento: string;
  edad: number;
  sexo: Sexo;
  rol_evento: RolEvento;
  estado_inscripcion: EstadoInscripcion;
  ficha_medica?: MedicalRecordDTO | null;
}

export interface EventMedicalRecordsDTO {
  evento_id: number;
  total: number;
  items: EventMedicalRecordItemDTO[];
}

export interface KitchenParticipantDTO {
  inscripcion_id: number;
  persona_id: number;
  dni: string;
  nombre_completo: string;
  edad: number;
  rol_evento: RolEvento;
  menu_especial?: string | null;
  restricciones_alimentarias?: string | null;
  alergias?: string | null;
  tutor_nombre?: string | null;
  tutor_telefono_emergencia?: string | null;
}

export interface KitchenSummaryDTO {
  evento_id: number;
  evento_nombre: string;
  total_inscriptos: number;
  total_con_restricciones_o_menu_especial: number;
  resumen_por_categoria: Record<string, number>;
  participantes: KitchenParticipantDTO[];
}

export interface GroupMemberDTO {
  asignacion_id: number;
  inscripcion_id: number;
  persona_id: number;
  dni: string;
  nombre_completo: string;
  sexo: Sexo;
  edad: number;
  rol_evento: RolEvento;
  es_capitan: boolean;
  notas?: string | null;
}

export interface SubgroupSummaryDTO {
  tipo_grupo: TipoGrupo;
  nombre_grupo: string;
  color?: string | null;
  total_integrantes: number;
  cantidad_masculino: number;
  cantidad_femenino: number;
  cantidad_otro: number;
  cupo_maximo?: number | null;
  lugares_disponibles?: number | null;
  sexo_permitido?: Sexo | null;
  profe_responsable_id?: number | null;
  capitanes: string[];
  integrantes: GroupMemberDTO[];
}

export interface EventSubgroupsDTO {
  evento_id: number;
  tipo_grupo: TipoGrupo;
  total_grupos: number;
  total_integrantes: number;
  grupos: SubgroupSummaryDTO[];
}

export interface SubgroupUnassignResponseDTO {
  evento_id: number;
  tipo_grupo: TipoGrupo;
  total_removidos: number;
  inscripcion_ids: number[];
}

export interface TransportParticipantDTO {
  inscripcion_id: number;
  persona_id: number;
  nombre_completo: string;
  dni: string;
  rol_evento: RolEvento;
  viaja_ida: boolean;
  viaja_vuelta: boolean;
  check_in_ida: boolean;
  check_in_vuelta: boolean;
  tutor_nombre?: string | null;
  tutor_telefono?: string | null;
  observaciones?: string | null;
}

export interface TransportRosterDTO {
  evento_id: number;
  total_inscriptos: number;
  total_viaja_ida: number;
  total_viaja_vuelta: number;
  total_check_in_ida: number;
  total_check_in_vuelta: number;
  participantes: TransportParticipantDTO[];
}

export interface InsuranceRosterRowDTO {
  numero_orden: number;
  apellido_nombre: string;
  dni: string;
  fecha_nacimiento: string;
  edad: number;
}

export interface InsuranceRosterDTO {
  evento_id: number;
  evento_nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
  total_asegurados: number;
  filas: InsuranceRosterRowDTO[];
}

export interface UserListDTO {
  total: number;
  items: UserDTO[];
}

export interface ExcelImportReportDTO {
  evento_id: number;
  evento_nombre: string;
  personas_creadas: number;
  personas_actualizadas: number;
  inscripciones_creadas: number;
  inscripciones_actualizadas: number;
  fichas_medicas_actualizadas: number;
  registros_financieros_cargados: number;
  asignaciones_grupos_cargadas: number;
  registros_transporte_cargados: number;
  errores: string[];
}

export interface SamiFilterOptionDTO {
  id: string;
  nombre: string;
}

export interface SamiFiltrosDisponiblesDTO {
  ministerios: SamiFilterOptionDTO[];
  celulas: SamiFilterOptionDTO[];
  estados: string[];
}

export interface SamiCandidateDTO {
  samiPersonaId: string;
  dni?: string | null;
  tieneDni?: boolean;
  nombre?: string | null;
  apellido?: string | null;
  nombreCompleto: string;
  fechaNacimiento?: string | null;
  edad?: number | null;
  sexo?: "M" | "F" | string | null;
  telefono?: string | null;
  email?: string | null;
  domicilio?: string | null;
  tutorNombre?: string | null;
  telefonoEmergencia?: string | null;
  tutorTelefono?: string | null;
  estadoEclesiastico: string;
  ministerios?: SamiFilterOptionDTO[];
  celula?: SamiFilterOptionDTO | null;
  yaInscriptoEnEvento: boolean;
}

export interface SamiCandidatesResponseDTO {
  iglesiaId?: string | null;
  generadoEn: string;
  total: number;
  omitidosSinDni: number;
  filtrosDisponibles?: SamiFiltrosDisponiblesDTO | null;
  items: SamiCandidateDTO[];
}

export interface ImportFromSamiRequestDTO {
  role: "Acampante" | "Profe";
  personas: Array<{
    samiPersonaId?: string;
    dni?: string | null;
    nombre?: string | null;
    apellido?: string | null;
    nombreCompleto: string;
    fechaNacimiento?: string | null;
    sexo?: string | null;
    telefono?: string | null;
    domicilio?: string | null;
    tutorNombre?: string | null;
    telefonoEmergencia?: string | null;
    tutorTelefono?: string | null;
  }>;
}

export interface ImportFromSamiResponseDTO {
  creados: number;
  yaInscriptos: number;
  errores: Array<{ dni: string; motivo: string }>;
}

export interface SamiConflictFieldDTO {
  field: string;
  label: string;
  samiValue: string;
  saacValue: string;
}

export interface SamiVisitantePreviewItemDTO {
  inscripcionId: number;
  personaId: number;
  dni: string;
  nombre?: string | null;
  apellido?: string | null;
  nombreCompleto: string;
  fechaNacimiento?: string | null;
  edad?: number | null;
  sexo?: "M" | "F" | string | null;
  telefono?: string | null;
  domicilio?: string | null;
  tutorNombre?: string | null;
  telefonoEmergencia?: string | null;
  tutorTelefono?: string | null;
  rolEvento: string;
  yaExisteEnSami: boolean;
  estadoSami: "YA_EXISTE" | "POSIBLE_COINCIDENCIA" | "NUEVO";
  samiPersonaIdSugerido?: string | null;
  samiNombreSugerido?: string | null;
  samiCurrentData?: Record<string, string | null> | null;
  conflicts?: SamiConflictFieldDTO[];
}

export interface SamiVisitantesPreviewResponseDTO {
  eventId: string;
  eventName: string;
  totalInscriptos: number;
  nuevosEnSami: number;
  posiblesCoincidencias?: number;
  yaExistenEnSami: number;
  omitidosSinDni: number;
  items: SamiVisitantePreviewItemDTO[];
}

export interface SyncVisitantesToSamiRequestDTO {
  dnis?: string[];
  personIds?: number[];
  inscripcionIds?: number[];
  fieldsToSync?: string[];
  allowOverwrite?: boolean;
  registerParticipation?: boolean;
  selecciones?: Array<{
    dni: string;
    accion?: "VINCULAR" | "CREAR";
    samiPersonaId?: string | null;
  }>;
}

export interface SyncVisitantesToSamiResponseDTO {
  creadosComoVisitante: number;
  yaExistianPorDni: number;
  vinculados?: number;
  omitidos: number;
  detalle: Array<{
    dni: string;
    accion: string;
    samiPersonaId?: string | null;
  }>;
}

export interface RegisterSamiParticipationsResponseDTO {
  registrados: number;
  yaRegistrados: number;
  omitidosSinVinculo: number;
  totalEnviados: number;
  datosCompletados?: number;
}

export interface InstallmentPlanDTO {
  id: number;
  evento_id: number;
  nombre: string;
  monto: string;
  fecha_vencimiento: string;
  orden: number;
}

export interface InstallmentStatusItemDTO {
  id: number;
  nombre: string;
  monto: string;
  fecha_vencimiento: string;
  orden: number;
  pagado: string;
  pendiente: string;
  estado: "PAGADA" | "PARCIAL" | "PENDIENTE" | "VENCIDA";
}

export interface InstallmentTemplateDTO {
  id: number;
  evento_id: number;
  nombre: string;
  descripcion?: string | null;
  es_default: boolean;
  cuotas: InstallmentPlanDTO[];
}

export interface InscriptionInstallmentPlanDTO {
  inscripcion_id: number;
  mode: "CUSTOM" | "TEMPLATE" | "DEFAULT" | "NONE" | string;
  template_id?: number | null;
  template_nombre?: string | null;
  cuotas: InstallmentStatusItemDTO[];
}

export interface EventInstallmentsOverviewDTO {
  total_al_dia: number;
  total_con_vencidas: number;
  total_con_parciales: number;
  total_sin_plan: number;
}

export interface EmergencyContactDTO {
  id: string;
  nombre: string;
  rol: string;
  telefono: string;
  observaciones?: string | null;
}

export interface EmergencyHospitalDTO {
  id: string;
  nombre: string;
  direccion: string;
  telefono?: string | null;
  observaciones?: string | null;
  maps_url?: string | null;
}

export interface EventEmergencyInfoDTO {
  contactos: EmergencyContactDTO[];
  hospitales: EmergencyHospitalDTO[];
}

export interface SamiHealthResponseDTO {
  configured: boolean;
  reachable: boolean;
  samiUrl?: string | null;
  statusCode?: number | null;
  latencyMs?: number | null;
  message: string;
  checkedAt: string;
}

export type TransportVehicleType =
  | "COLECTIVO"
  | "TRAFIC"
  | "COMBI"
  | "AUTO"
  | "OTRO";

export type TransportVehicleTramo = "IDA" | "VUELTA" | "AMBOS";

export interface TransportVehiclePassengerDTO {
  id: number;
  vehicle_id: number;
  inscripcion_id: number;
  tramo: "IDA" | "VUELTA";
  subio: boolean;
  nombre_completo: string;
  dni: string;
  rol_evento: string;
  tutor_telefono?: string | null;
}

export interface TransportVehicleDTO {
  id: number;
  evento_id: number;
  nombre: string;
  tipo: TransportVehicleType;
  capacidad_asientos: number;
  patente_opcional?: string | null;
  responsable_nombre?: string | null;
  responsable_telefono?: string | null;
  observaciones?: string | null;
  tramo: TransportVehicleTramo;
  ocupados_ida: number;
  ocupados_vuelta: number;
  pasajeros: TransportVehiclePassengerDTO[];
}

export interface TransportVehicleCreateDTO {
  nombre: string;
  tipo: TransportVehicleType;
  capacidad_asientos: number;
  patente_opcional?: string;
  responsable_nombre?: string;
  responsable_telefono?: string;
  observaciones?: string;
  tramo: TransportVehicleTramo;
}

export interface ActivityCategoryDTO {
  id: number;
  event_id: number;
  nombre: string;
  color: string;
  icono: string;
  orden: number;
}

export interface ScheduleActivityDTO {
  id: number;
  event_id: number;
  categoria_id?: number | null;
  titulo: string;
  descripcion?: string | null;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  ubicacion?: string | null;
  responsable?: string | null;
  notas?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface EventScheduleResponseDTO {
  permitir_solapamiento_cronograma: boolean;
  cronograma_hitos_por_dia?: Record<string, string[]>;
  categories: ActivityCategoryDTO[];
  activities: ScheduleActivityDTO[];
}

export interface EventAgendaSyncResponseDTO {
  synced: boolean;
  sami_agenda_event_id?: string | null;
  synced_at?: string | null;
  message: string;
}
