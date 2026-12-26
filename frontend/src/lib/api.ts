import { useAppStore } from "@/store/useAppStore";
import { OFFLINE_SESSION_TOKEN, useAuthStore } from "@/store/useAuthStore";
import { trackRequestEnd, trackRequestStart } from "@/lib/networkActivity";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  AccountStatementDTO,
  ActivityCategoryDTO,
  EnrollmentDTO,
  EnrollmentListDTO,
  EventAgendaSyncResponseDTO,
  EventCollaboratorsListDTO,
  EventDTO,
  EventFinancialSummaryDTO,
  EventInvitationDTO,
  EventMedicalRecordsDTO,
  EventScheduleResponseDTO,
  EventStatus,
  EventSubgroupsDTO,
  ExcelImportReportDTO,
  ExpenseCategory,
  ExpenseDTO,
  ExpenseListDTO,
  ExternalInviteDTO,
  ExternalInvitePublicInfoDTO,
  ExternalInviteVigencia,
  ImportFromSamiRequestDTO,
  ImportFromSamiResponseDTO,
  InstallmentPlanDTO,
  InstallmentStatusItemDTO,
  InsuranceRosterDTO,
  KitchenSummaryDTO,
  EstadoInscripcion,
  EventEmergencyInfoDTO,
  EventInstallmentsOverviewDTO,
  InscriptionInstallmentPlanDTO,
  InstallmentTemplateDTO,
  MedicalRecordDTO,
  MetodoPago,
  PendingBalancesDTO,
  RegisterRequestCodeResponseDTO,
  RegisterSamiParticipationsResponseDTO,
  RolEvento,
  RoleName,
  SamiCandidatesResponseDTO,
  SamiHealthResponseDTO,
  SamiVisitantesPreviewResponseDTO,
  ScheduleActivityDTO,
  Sexo,
  SubgroupUnassignResponseDTO,
  SyncVisitantesToSamiRequestDTO,
  SyncVisitantesToSamiResponseDTO,
  TeamRenameResponseDTO,
  TipoGrupo,
  TokenResponseDTO,
  TransportRosterDTO,
  TransportVehicleCreateDTO,
  TransportVehicleDTO,
  UserDTO,
  UserListDTO,
} from "@/types/saac";

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || "/api/v1";

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(
    status: number,
    message: string,
    data?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const authState = useAuthStore.getState();
  const token = authState.token;
  const isAuthPublicPath =
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/google") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/external-invite");

  if (token === OFFLINE_SESSION_TOKEN && !isAuthPublicPath) {
    throw new TypeError("Offline session active");
  }

  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token && token !== OFFLINE_SESSION_TOKEN) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  trackRequestStart();
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    if (response.status === 401 && !isAuthPublicPath) {
      const appState = useAppStore.getState();
      const keepOffline =
        appState.campOfflineMode ||
        appState.pendingMutationsCount > 0 ||
        (typeof navigator !== "undefined" && !navigator.onLine);
      if (keepOffline && authState.user) {
        authState.markSessionExpiredOffline();
        useSnackbarStore.getState().show({
          message:
            "Tu sesión venció, pero seguís trabajando con los datos guardados. Cuando tengas señal, volvé a iniciar sesión para sincronizar.",
          tone: "warning",
        });
      } else {
        authState.logout();
      }
    }

    if (!response.ok) {
      let detail = `Error HTTP ${response.status}`;
      let parsedBody: Record<string, unknown> | undefined;
      try {
        const errBody = await response.json();
        if (errBody && typeof errBody === "object") {
          parsedBody = errBody as Record<string, unknown>;
        }
        if (typeof errBody?.detail === "string") {
          detail = errBody.detail;
        } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
          detail = errBody.detail[0].msg;
        }
      } catch {
        // ignore non-JSON body
      }
      throw new ApiError(response.status, detail, parsedBody);
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  } finally {
    trackRequestEnd();
  }
}

export const saacApi = {
  // --- Auth ---
  login: (username: string, password: string) =>
    request<TokenResponseDTO>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  googleLogin: (id_token: string) =>
    request<TokenResponseDTO>("/auth/google", {
      method: "POST",
      body: JSON.stringify({ id_token }),
    }),

  ssoSamiLogin: (ticket: string) =>
    request<TokenResponseDTO>("/auth/sso-sami", {
      method: "POST",
      body: JSON.stringify({ ticket }),
    }),

  requestRegisterCode: (payload: {
    nombre_completo: string;
    email: string;
    password: string;
  }) =>
    request<RegisterRequestCodeResponseDTO>("/auth/register/request-code", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  verifyRegisterCode: (email: string, code: string) =>
    request<TokenResponseDTO>("/auth/register/verify", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),

  me: () => request<UserDTO>("/auth/me"),

  // --- Users & RBAC Admin ---
  listUsers: (params?: {
    role?: string;
    activo?: string;
    search?: string;
  }) => {
    const clean: Record<string, string> = {};
    if (params?.role) clean.role = params.role;
    if (params?.activo) clean.activo = params.activo;
    if (params?.search) clean.search = params.search;
    const qs = Object.keys(clean).length
      ? `?${new URLSearchParams(clean).toString()}`
      : "";
    return request<UserListDTO>(`/users${qs}`);
  },

  createUser: (payload: {
    nombre_completo: string;
    email: string;
    username?: string;
    password: string;
    roles: RoleName[];
    activo?: boolean;
  }) =>
    request<UserDTO>("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: number,
    payload: {
      nombre_completo?: string;
      email?: string;
      roles?: RoleName[];
      activo?: boolean;
    }
  ) =>
    request<UserDTO>(`/users/${userId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (userId: number, new_password: string) =>
    request<UserDTO>(`/users/${userId}/reset-password`, {
      method: "PUT",
      body: JSON.stringify({ new_password }),
    }),

  deleteUser: (userId: number) =>
    request<void>(`/users/${userId}`, {
      method: "DELETE",
    }),

  importExcel: (file: File, eventoId?: number | null) => {
    const formData = new FormData();
    formData.append("file", file);
    if (eventoId) {
      formData.append("evento_id", String(eventoId));
    }
    return request<ExcelImportReportDTO>("/admin/import-excel", {
      method: "POST",
      body: formData,
    });
  },

  // --- Events & Collaborators (Phase 7 Multi-Camp) ---
  listEvents: () => request<EventDTO[]>("/events/"),

  createEvent: (payload: {
    nombre: string;
    ubicacion?: string;
    costo_base: string;
    costo_profe?: string;
    fecha_inicio: string;
    fecha_fin: string;
    hora_inicio?: string;
    hora_fin?: string;
    sincronizar_agenda_sami?: boolean;
    activo?: boolean;
  }) =>
    request<EventDTO>("/events", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listEventCollaborators: (eventId: number) =>
    request<EventCollaboratorsListDTO>(`/events/${eventId}/collaborators`),

  inviteCollaborator: (eventId: number, email: string, rol: RoleName) =>
    request<EventInvitationDTO>(`/events/${eventId}/invitations`, {
      method: "POST",
      body: JSON.stringify({ email, rol }),
    }),

  revokeCollaborator: (eventId: number, userId: number) =>
    request<void>(`/events/${eventId}/collaborators/${userId}`, {
      method: "DELETE",
    }),

  revokeInvitation: (eventId: number, invitationId: number) =>
    request<void>(`/events/${eventId}/invitations/${invitationId}`, {
      method: "DELETE",
    }),

  listExternalInvites: (eventId: number) =>
    request<ExternalInviteDTO[]>(`/events/${eventId}/external-invites`),

  createExternalInvite: (
    eventId: number,
    payload: {
      rol: RoleName;
      vigencia: ExternalInviteVigencia;
      email?: string | null;
    }
  ) =>
    request<ExternalInviteDTO>(`/events/${eventId}/external-invites`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  revokeExternalInvite: (eventId: number, inviteId: number) =>
    request<void>(`/events/${eventId}/external-invites/${inviteId}`, {
      method: "DELETE",
    }),

  getExternalInviteInfo: (token: string) =>
    request<ExternalInvitePublicInfoDTO>(
      `/auth/external-invite/${encodeURIComponent(token)}`
    ),

  acceptExternalInvite: (
    token: string,
    payload: { nombre_completo: string; email: string; password: string }
  ) =>
    request<TokenResponseDTO>(
      `/auth/external-invite/${encodeURIComponent(token)}/accept`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  updateEvent: (
    eventId: number,
    payload: {
      nombre?: string;
      ubicacion?: string;
      ubicacion_url?: string | null;
      coordenadas?: string | null;
      es_general_iglesia?: boolean;
      ministerio_id?: string | null;
      ministerio_nombre?: string | null;
      costo_base?: string;
      costo_profe?: string;
      fecha_inicio?: string;
      fecha_fin?: string;
      hora_inicio?: string;
      hora_fin?: string;
      sincronizar_agenda_sami?: boolean;
      permitir_solapamiento_cronograma?: boolean;
    }
  ) =>
    request<EventDTO>(`/events/${eventId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  updateEventStatus: (eventId: number, status: EventStatus) =>
    request<EventDTO>(`/events/${eventId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  deleteEvent: (eventId: number) =>
    request<void>(`/events/${eventId}`, {
      method: "DELETE",
    }),

  importEventExcel: (eventId: number, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<ExcelImportReportDTO>(`/events/${eventId}/import-excel`, {
      method: "POST",
      body: formData,
    });
  },

  listSamiCandidates: (
    eventId: number,
    params?: {
      ministerioId?: string;
      edadMin?: string;
      edadMax?: string;
      q?: string;
    }
  ) => {
    const qsObj: Record<string, string> = {};
    if (params?.ministerioId) qsObj.ministerioId = params.ministerioId;
    if (params?.edadMin) qsObj.edadMin = params.edadMin;
    if (params?.edadMax) qsObj.edadMax = params.edadMax;
    if (params?.q) qsObj.q = params.q;
    const qs = new URLSearchParams(qsObj).toString();
    return request<SamiCandidatesResponseDTO>(
      `/events/${eventId}/sami-candidates${qs ? `?${qs}` : ""}`
    );
  },

  importFromSami: (eventId: number, payload: ImportFromSamiRequestDTO) =>
    request<ImportFromSamiResponseDTO>(`/events/${eventId}/import-from-sami`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSamiVisitantesPreview: (eventId: number) =>
    request<SamiVisitantesPreviewResponseDTO>(
      `/events/${eventId}/sami-visitantes-preview`
    ),

  syncVisitantesToSami: (
    eventId: number,
    payload: SyncVisitantesToSamiRequestDTO
  ) =>
    request<SyncVisitantesToSamiResponseDTO>(
      `/events/${eventId}/sync-visitantes-to-sami`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  registerSamiParticipations: (eventId: number) =>
    request<RegisterSamiParticipationsResponseDTO>(
      `/events/${eventId}/register-sami-participations`,
      {
        method: "POST",
      }
    ),

  // --- Enrollments ---
  listEventEnrollments: (eventId: number, params?: Record<string, string>) => {
    const qs = params ? `?${new URLSearchParams(params).toString()}` : "";
    return request<EnrollmentListDTO>(`/enrollments/event/${eventId}${qs}`);
  },

  createEnrollment: (payload: {
    evento_id: number;
    persona: {
      dni: string;
      nombre_completo: string;
      apellido?: string;
      nombre?: string;
      fecha_nacimiento: string;
      sexo: Sexo;
      tutor_nombre?: string;
      tutor_telefono?: string;
    };
    rol_evento: RolEvento;
    va_colectivo_ida?: boolean;
    va_colectivo_vuelta?: boolean;
  }) =>
    request<EnrollmentDTO>("/enrollments/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateEnrollment: (
    enrollmentId: number,
    payload: {
      nombre_completo?: string;
      apellido?: string;
      nombre?: string;
      dni?: string;
      fecha_nacimiento?: string;
      sexo?: Sexo;
      direccion?: string;
      tutor_nombre?: string;
      tutor_telefono?: string;
      rol_evento?: RolEvento;
      estado_inscripcion?: EstadoInscripcion;
      va_colectivo_ida?: boolean;
      va_colectivo_vuelta?: boolean;
    }
  ) =>
    request<EnrollmentDTO>(`/enrollments/${enrollmentId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  toggleEnrollmentAttendance: (enrollmentId: number, asiste: boolean) =>
    request<EnrollmentDTO>(`/enrollments/${enrollmentId}/attendance`, {
      method: "PATCH",
      body: JSON.stringify({ asiste }),
    }),

  deleteEnrollment: (enrollmentId: number) =>
    request<void>(`/enrollments/${enrollmentId}`, {
      method: "DELETE",
    }),

  // --- Financial Module (Phase 2) ---
  getFinancialSummary: (eventId: number) =>
    request<EventFinancialSummaryDTO>(`/events/${eventId}/financial-summary`),

  getInscriptionStatement: (inscriptionId: number) =>
    request<AccountStatementDTO>(`/inscriptions/${inscriptionId}/statement`),

  createPayment: (payload: {
    inscripcion_id: number;
    monto: string;
    metodo_pago: MetodoPago;
    fecha_pago: string;
    comprobante?: string;
    observaciones?: string;
    cuota_id?: number | null;
    concepto?: string | null;
  }) =>
    request("/payments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listInstallmentPlans: (eventId: number) =>
    request<InstallmentPlanDTO[]>(`/events/${eventId}/installment-plans`),

  createInstallmentPlan: (
    eventId: number,
    payload: {
      nombre: string;
      monto: string;
      fecha_vencimiento: string;
      orden: number;
    }
  ) =>
    request<InstallmentPlanDTO>(`/events/${eventId}/installment-plans`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteInstallmentPlan: (eventId: number, planId: number) =>
    request<void>(`/events/${eventId}/installment-plans/${planId}`, {
      method: "DELETE",
    }),

  getInscriptionInstallmentStatus: (inscriptionId: number) =>
    request<InstallmentStatusItemDTO[]>(
      `/inscriptions/${inscriptionId}/installment-status`
    ),

  listInstallmentTemplates: (eventId: number) =>
    request<InstallmentTemplateDTO[]>(`/events/${eventId}/installment-templates`),

  createInstallmentTemplate: (
    eventId: number,
    payload: {
      nombre: string;
      descripcion?: string | null;
      es_default?: boolean;
      cuotas: Array<{
        nombre: string;
        monto: string;
        fecha_vencimiento: string;
        orden: number;
      }>;
    }
  ) =>
    request<InstallmentTemplateDTO>(`/events/${eventId}/installment-templates`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteInstallmentTemplate: (eventId: number, templateId: number) =>
    request<void>(`/events/${eventId}/installment-templates/${templateId}`, {
      method: "DELETE",
    }),

  getInscriptionInstallmentPlan: (inscriptionId: number) =>
    request<InscriptionInstallmentPlanDTO>(
      `/inscriptions/${inscriptionId}/installment-plan`
    ),

  assignInscriptionInstallmentPlan: (
    inscriptionId: number,
    payload: {
      template_id?: number | null;
      custom_cuotas?: Array<{
        nombre: string;
        monto: string;
        fecha_vencimiento: string;
        orden: number;
      }> | null;
    }
  ) =>
    request<InscriptionInstallmentPlanDTO>(
      `/inscriptions/${inscriptionId}/installment-plan`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    ),

  getEventInstallmentsOverview: (eventId: number) =>
    request<EventInstallmentsOverviewDTO>(
      `/events/${eventId}/installments-overview`
    ),

  getEventEmergencyInfo: (eventId: number) =>
    request<EventEmergencyInfoDTO>(`/events/${eventId}/emergency-info`),

  upsertEventEmergencyInfo: (eventId: number, payload: EventEmergencyInfoDTO) =>
    request<EventEmergencyInfoDTO>(`/events/${eventId}/emergency-info`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  downloadPaymentReceipt: async (
    paymentId: number,
    format: "a4" | "80mm" = "a4"
  ) => {
    const token = useAuthStore.getState().token;
    trackRequestStart();
    try {
      const response = await fetch(
        `${API_BASE}/payments/${paymentId}/receipt?format=${format}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!response.ok) {
        throw new Error(`No se pudo descargar el comprobante (${response.status})`);
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename =
        match?.[1] || `comprobante_pago_${paymentId}_${format}.pdf`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      trackRequestEnd();
    }
  },

  createSalesCredit: (payload: {
    inscripcion_id: number;
    actividad: string;
    monto: string;
    fecha_acreditacion: string;
    observaciones?: string;
  }) =>
    request("/sales-credits", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createOfferingFund: (payload: {
    evento_id: number;
    origen: string;
    monto_total: string;
    fecha_ingreso: string;
    observaciones?: string;
  }) =>
    request("/offerings/funds", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  assignOffering: (payload: {
    inscripcion_id: number;
    monto: string;
    motivo: string;
    fecha_asignacion: string;
  }) =>
    request("/offerings/assign", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  overrideTariff: (
    inscriptionId: number,
    payload: { nueva_tarifa: string; motivo: string }
  ) =>
    request(`/inscriptions/${inscriptionId}/tariff`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // --- Expenses (Phase 8) ---
  listExpenses: (eventId: number, category?: ExpenseCategory | "ALL") => {
    const qs =
      category && category !== "ALL"
        ? `?category=${encodeURIComponent(category)}`
        : "";
    return request<ExpenseListDTO>(`/events/${eventId}/expenses${qs}`);
  },

  createExpense: (
    eventId: number,
    payload: {
      amount: string;
      concept: string;
      category: ExpenseCategory;
      payment_method: MetodoPago;
      date: string;
      receipt_url?: string;
    }
  ) =>
    request<ExpenseDTO>(`/events/${eventId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteExpense: (eventId: number, expenseId: number) =>
    request<void>(`/events/${eventId}/expenses/${expenseId}`, {
      method: "DELETE",
    }),

  getPendingBalances: (eventId: number) =>
    request<PendingBalancesDTO>(`/events/${eventId}/pending-balances`),

  // --- Medical & Kitchen (Phase 3) ---
  getMedicalRecords: (eventId: number) =>
    request<EventMedicalRecordsDTO>(`/events/${eventId}/medical-records`),

  getKitchenSummary: (eventId: number) =>
    request<KitchenSummaryDTO>(`/events/${eventId}/kitchen-summary`),

  updateMedicalRecord: (
    inscriptionId: number,
    payload: Partial<MedicalRecordDTO>
  ) =>
    request<MedicalRecordDTO>(
      `/inscriptions/${inscriptionId}/medical-record`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    ),

  // --- Subgroups & Logistics (Phase 4) ---
  getSubgroups: (eventId: number, tipoGrupo: TipoGrupo) =>
    request<EventSubgroupsDTO>(`/events/${eventId}/subgroups/${tipoGrupo}`),

  assignSubgroups: (
    eventId: number,
    asignaciones: Array<{
      inscripcion_id: number;
      tipo_grupo: TipoGrupo;
      nombre_grupo: string;
      color?: string | null;
      es_capitan?: boolean;
      cupo_maximo?: number | null;
      sexo_permitido?: Sexo | null;
      notas?: string | null;
    }>
  ) =>
    request(`/events/${eventId}/subgroups/assign`, {
      method: "POST",
      body: JSON.stringify({ asignaciones }),
    }),

  unassignSubgroups: (
    eventId: number,
    tipo_grupo: TipoGrupo,
    inscripcion_ids: number[]
  ) =>
    request<SubgroupUnassignResponseDTO>(
      `/events/${eventId}/subgroups/unassign`,
      {
        method: "POST",
        body: JSON.stringify({ tipo_grupo, inscripcion_ids }),
      }
    ),

  renameTeam: (
    eventId: number,
    teamId: string,
    nuevo_nombre: string,
    color?: string | null
  ) =>
    request<TeamRenameResponseDTO>(
      `/events/${eventId}/subgroups/teams/${encodeURIComponent(teamId)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          nuevo_nombre,
          ...(color !== undefined ? { color } : {}),
        }),
      }
    ),

  renameSubgroup: (
    eventId: number,
    tipoGrupo: TipoGrupo,
    groupId: string,
    nuevo_nombre: string,
    color?: string | null
  ) =>
    request<TeamRenameResponseDTO>(
      `/events/${eventId}/subgroups/${encodeURIComponent(tipoGrupo)}/${encodeURIComponent(groupId)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          nuevo_nombre,
          ...(color !== undefined ? { color } : {}),
        }),
      }
    ),

  getTransportRoster: (eventId: number) =>
    request<TransportRosterDTO>(`/events/${eventId}/transport`),

  updateTransport: (
    inscriptionId: number,
    payload: {
      viaja_ida: boolean;
      viaja_vuelta: boolean;
      check_in_ida: boolean;
      check_in_vuelta: boolean;
      observaciones?: string | null;
    }
  ) =>
    request(`/inscriptions/${inscriptionId}/transport`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getInsuranceRoster: (eventId: number) =>
    request<InsuranceRosterDTO>(`/events/${eventId}/reports/insurance`),

  downloadReport: async (
    eventId: number,
    params: {
      report_type:
        | "insurance"
        | "transport"
        | "subgroups"
        | "kitchen"
        | "financial";
      format: "pdf" | "xlsx";
      tipo_grupo?: TipoGrupo;
      vehicle_ids?: number[];
      tramo?: "AMBOS" | "IDA" | "VUELTA";
    }
  ) => {
    const token = useAuthStore.getState().token;
    const qs = new URLSearchParams({
      report_type: params.report_type,
      format: params.format,
      ...(params.tipo_grupo ? { tipo_grupo: params.tipo_grupo } : {}),
      ...(params.vehicle_ids && params.vehicle_ids.length > 0
        ? { vehicle_ids: params.vehicle_ids.join(",") }
        : {}),
      ...(params.tramo ? { tramo: params.tramo } : {}),
    });

    trackRequestStart();
    try {
      const response = await fetch(
        `${API_BASE}/events/${eventId}/reports/export?${qs.toString()}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      if (!response.ok) {
        let detail = `No se pudo generar el reporte (HTTP ${response.status})`;
        try {
          const body = await response.json();
          if (body?.detail) detail = body.detail;
        } catch {
          // ignore
        }
        throw new ApiError(response.status, detail);
      }

      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename =
        match?.[1] ||
        `saac_${params.report_type}_evento_${eventId}.${params.format}`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      trackRequestEnd();
    }
  },

  getSamiHealth: () => request<SamiHealthResponseDTO>("/users/sami-health"),

  // --- Multi-vehicle Transport ---
  listTransportVehicles: (eventId: number) =>
    request<TransportVehicleDTO[]>(`/events/${eventId}/transports`),

  createTransportVehicle: (
    eventId: number,
    payload: TransportVehicleCreateDTO
  ) =>
    request<TransportVehicleDTO>(`/events/${eventId}/transports`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTransportVehicle: (
    eventId: number,
    vehicleId: number,
    payload: Partial<TransportVehicleCreateDTO>
  ) =>
    request<TransportVehicleDTO>(
      `/events/${eventId}/transports/${vehicleId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  deleteTransportVehicle: (eventId: number, vehicleId: number) =>
    request<void>(`/events/${eventId}/transports/${vehicleId}`, {
      method: "DELETE",
    }),

  assignTransportPassenger: (
    eventId: number,
    vehicleId: number,
    payload: {
      inscripcion_id: number;
      tramo: "IDA" | "VUELTA";
      mover?: boolean;
      subio?: boolean;
    }
  ) =>
    request<TransportVehicleDTO>(
      `/events/${eventId}/transports/${vehicleId}/passengers`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  toggleTransportPassengerCheckIn: (
    eventId: number,
    vehicleId: number,
    inscripcionId: number,
    payload: { tramo: "IDA" | "VUELTA"; subio: boolean }
  ) =>
    request<TransportVehicleDTO>(
      `/events/${eventId}/transports/${vehicleId}/passengers/${inscripcionId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  removeTransportPassenger: (
    eventId: number,
    vehicleId: number,
    inscripcionId: number,
    tramo: "IDA" | "VUELTA"
  ) =>
    request<void>(
      `/events/${eventId}/transports/${vehicleId}/passengers/${inscripcionId}?tramo=${tramo}`,
      { method: "DELETE" }
    ),

  // === Sync de Campamento a Agenda de SAMI ===
  syncEventAgendaToSami: (eventId: number) =>
    request<EventAgendaSyncResponseDTO>(`/events/${eventId}/sync-agenda-sami`, {
      method: "POST",
    }),

  // === Cronograma de Actividades ===
  getEventSchedule: (
    eventId: number,
    params?: { fecha?: string; categoria_id?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params?.fecha) qs.set("fecha", params.fecha);
    if (params?.categoria_id) qs.set("categoria_id", String(params.categoria_id));
    const q = qs.toString();
    return request<EventScheduleResponseDTO>(
      `/events/${eventId}/schedule/activities${q ? `?${q}` : ""}`
    );
  },

  createActivityCategory: (
    eventId: number,
    payload: { nombre: string; color: string; icono: string; orden?: number }
  ) =>
    request<ActivityCategoryDTO>(`/events/${eventId}/schedule/categories`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateActivityCategory: (
    eventId: number,
    categoryId: number,
    payload: { nombre?: string; color?: string; icono?: string; orden?: number }
  ) =>
    request<ActivityCategoryDTO>(
      `/events/${eventId}/schedule/categories/${categoryId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  deleteActivityCategory: (eventId: number, categoryId: number) =>
    request<void>(`/events/${eventId}/schedule/categories/${categoryId}`, {
      method: "DELETE",
    }),

  createScheduleActivity: (
    eventId: number,
    payload: {
      categoria_id?: number | null;
      titulo: string;
      descripcion?: string | null;
      fecha: string;
      hora_inicio: string;
      hora_fin: string;
      ubicacion?: string | null;
      responsable?: string | null;
      notas?: string | null;
    }
  ) =>
    request<ScheduleActivityDTO>(`/events/${eventId}/schedule/activities`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateScheduleActivity: (
    eventId: number,
    activityId: number,
    payload: {
      categoria_id?: number | null;
      clear_categoria?: boolean;
      titulo?: string;
      descripcion?: string | null;
      fecha?: string;
      hora_inicio?: string;
      hora_fin?: string;
      ubicacion?: string | null;
      responsable?: string | null;
      notas?: string | null;
    }
  ) =>
    request<ScheduleActivityDTO>(
      `/events/${eventId}/schedule/activities/${activityId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  deleteScheduleActivity: (eventId: number, activityId: number) =>
    request<void>(`/events/${eventId}/schedule/activities/${activityId}`, {
      method: "DELETE",
    }),

  updateScheduleSettings: (
    eventId: number,
    payload: boolean | {
      permitir_solapamiento_cronograma?: boolean;
      cronograma_hitos_por_dia?: Record<string, string[]>;
    }
  ) =>
    request<{
      permitir_solapamiento_cronograma: boolean;
      cronograma_hitos_por_dia?: Record<string, string[]>;
    }>(`/events/${eventId}/schedule/settings`, {
      method: "PATCH",
      body: JSON.stringify(
        typeof payload === "boolean"
          ? { permitir_solapamiento_cronograma: payload }
          : payload
      ),
    }),

  downloadSchedulePdf: async (eventId: number) => {
    const authState = useAuthStore.getState();
    const res = await fetch(`${API_BASE}/events/${eventId}/schedule/pdf`, {
      headers: authState.token
        ? { Authorization: `Bearer ${authState.token}` }
        : undefined,
    });
    if (!res.ok) {
      throw new ApiError(res.status, "No se pudo descargar el PDF del cronograma.");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cronograma_evento_${eventId}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
