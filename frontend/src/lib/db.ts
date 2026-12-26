import Dexie, { type Table } from "dexie";
import type {
  AccountStatementDTO,
  EnrollmentDTO,
  EstadoInscripcion,
  EventDTO,
  EventFinancialSummaryDTO,
  EventMedicalRecordsDTO,
  EventScheduleResponseDTO,
  EventSubgroupsDTO,
  ExpenseCategory,
  ExpenseListDTO,
  GrupoSanguineo,
  InsuranceRosterDTO,
  KitchenSummaryDTO,
  MetodoPago,
  PendingBalancesDTO,
  RolEvento,
  Sexo,
  TipoGrupo,
  TransportRosterDTO,
} from "@/types/saac";

export interface CachedSnapshot<T> {
  key: string;
  evento_id: number;
  updated_at: string;
  data: T;
}

export interface PendingTransportMutation {
  id?: number;
  inscripcion_id: number;
  evento_id: number;
  viaja_ida: boolean;
  viaja_vuelta: boolean;
  check_in_ida: boolean;
  check_in_vuelta: boolean;
  observaciones?: string | null;
  queued_at: string;
}

export type OfflineActionType =
  | "PAYMENT"
  | "SALES_CREDIT"
  | "OFFERING"
  | "EXPENSE"
  | "ENROLLMENT_CREATE"
  | "ENROLLMENT_UPDATE"
  | "ENROLLMENT_ATTENDANCE"
  | "MEDICAL_UPDATE";

export interface OfflinePaymentPayload {
  inscripcion_id: number;
  monto: string;
  metodo_pago: MetodoPago;
  fecha_pago: string;
  comprobante?: string;
}

export interface OfflineSalesCreditPayload {
  inscripcion_id: number;
  actividad: string;
  monto: string;
  fecha_acreditacion: string;
}

export interface OfflineOfferingPayload {
  inscripcion_id: number;
  monto: string;
  motivo: string;
  fecha_asignacion: string;
}

export interface OfflineExpensePayload {
  event_id: number;
  amount: string;
  concept: string;
  category: ExpenseCategory;
  payment_method: MetodoPago;
  date: string;
  receipt_url?: string;
}

export interface OfflineEnrollmentCreatePayload {
  evento_id: number;
  persona: {
    dni: string;
    nombre_completo: string;
    fecha_nacimiento: string;
    sexo: Sexo;
    direccion?: string;
    tutor_nombre?: string;
    tutor_telefono?: string;
  };
  rol_evento: RolEvento;
  va_colectivo_ida: boolean;
  va_colectivo_vuelta: boolean;
}

export interface OfflineEnrollmentUpdatePayload {
  enrollment_id: number;
  data: {
    nombre_completo?: string;
    dni?: string;
    fecha_nacimiento?: string;
    sexo?: Sexo;
    direccion?: string;
    tutor_nombre?: string;
    tutor_telefono?: string;
    rol_evento?: RolEvento;
    va_colectivo_ida?: boolean;
    va_colectivo_vuelta?: boolean;
    estado_inscripcion?: EstadoInscripcion;
  };
}

export interface OfflineEnrollmentAttendancePayload {
  enrollment_id: number;
  asiste: boolean;
}

export interface OfflineMedicalUpdatePayload {
  inscription_id: number;
  data: {
    obra_social?: string | null;
    numero_afiliado?: string | null;
    grupo_sanguineo?: GrupoSanguineo | null;
    alergias?: string | null;
    afecciones_cardiacas?: string | null;
    afecciones_asmaticas?: string | null;
    restricciones_alimentarias?: string | null;
    menu_especial?: string | null;
    tutor_nombre?: string | null;
    tutor_telefono_emergencia?: string | null;
    dni_dorso_url?: string | null;
    dni_reverso_url?: string | null;
  };
}

export interface PendingOfflineAction {
  id?: number;
  evento_id: number;
  type: OfflineActionType;
  payload: unknown;
  label: string;
  queued_at: string;
}

/**
 * Offline-First IndexedDB database ("Modo Campamento").
 * Persists Events, Enrollments (Campers), Finances (Summary, Expenses, Pending Balances,
 * Account Statements), Medical Records, Kitchen Summary, Insurance Roster, Transport Roster,
 * Subgroups, and queued offline mutations for seamless sync on reconnect.
 */
class SaacOfflineDB extends Dexie {
  events!: Table<EventDTO, number>;
  enrollments!: Table<CachedSnapshot<EnrollmentDTO[]>, string>;
  medicalRecords!: Table<CachedSnapshot<EventMedicalRecordsDTO>, string>;
  kitchenSummaries!: Table<CachedSnapshot<KitchenSummaryDTO>, string>;
  insuranceRosters!: Table<CachedSnapshot<InsuranceRosterDTO>, string>;
  transportRosters!: Table<CachedSnapshot<TransportRosterDTO>, string>;
  subgroups!: Table<CachedSnapshot<EventSubgroupsDTO>, string>;
  financialSummaries!: Table<CachedSnapshot<EventFinancialSummaryDTO>, string>;
  expenses!: Table<CachedSnapshot<ExpenseListDTO>, string>;
  pendingBalances!: Table<CachedSnapshot<PendingBalancesDTO>, string>;
  accountStatements!: Table<CachedSnapshot<AccountStatementDTO>, string>;
  schedules!: Table<CachedSnapshot<EventScheduleResponseDTO>, string>;
  pendingTransportMutations!: Table<PendingTransportMutation, number>;
  pendingOfflineActions!: Table<PendingOfflineAction, number>;

  constructor() {
    super("saac_camp_offline_db");
    this.version(1).stores({
      events: "id, activo, año",
      enrollments: "key, evento_id, updated_at",
      medicalRecords: "key, evento_id, updated_at",
      kitchenSummaries: "key, evento_id, updated_at",
      insuranceRosters: "key, evento_id, updated_at",
      transportRosters: "key, evento_id, updated_at",
      subgroups: "key, evento_id, updated_at",
      pendingTransportMutations: "++id, inscripcion_id, evento_id, queued_at",
    });
    this.version(2).stores({
      events: "id, activo, año",
      enrollments: "key, evento_id, updated_at",
      medicalRecords: "key, evento_id, updated_at",
      kitchenSummaries: "key, evento_id, updated_at",
      insuranceRosters: "key, evento_id, updated_at",
      transportRosters: "key, evento_id, updated_at",
      subgroups: "key, evento_id, updated_at",
      financialSummaries: "key, evento_id, updated_at",
      expenses: "key, evento_id, updated_at",
      pendingBalances: "key, evento_id, updated_at",
      accountStatements: "key, evento_id, updated_at",
      pendingTransportMutations: "++id, inscripcion_id, evento_id, queued_at",
      pendingOfflineActions: "++id, evento_id, type, queued_at",
    });
    this.version(3).stores({
      events: "id, activo, año",
      enrollments: "key, evento_id, updated_at",
      medicalRecords: "key, evento_id, updated_at",
      kitchenSummaries: "key, evento_id, updated_at",
      insuranceRosters: "key, evento_id, updated_at",
      transportRosters: "key, evento_id, updated_at",
      subgroups: "key, evento_id, updated_at",
      financialSummaries: "key, evento_id, updated_at",
      expenses: "key, evento_id, updated_at",
      pendingBalances: "key, evento_id, updated_at",
      accountStatements: "key, evento_id, updated_at",
      schedules: "key, evento_id, updated_at",
      pendingTransportMutations: "++id, inscripcion_id, evento_id, queued_at",
      pendingOfflineActions: "++id, evento_id, type, queued_at",
    });
  }
}

export const offlineDb = new SaacOfflineDB();

export const cacheKeys = {
  enrollments: (eventId: number) => `enrollments:${eventId}`,
  medical: (eventId: number) => `medical:${eventId}`,
  kitchen: (eventId: number) => `kitchen:${eventId}`,
  insurance: (eventId: number) => `insurance:${eventId}`,
  transport: (eventId: number) => `transport:${eventId}`,
  subgroups: (eventId: number, tipo: TipoGrupo) =>
    `subgroups:${eventId}:${tipo}`,
  financialSummary: (eventId: number) => `financial-summary:${eventId}`,
  expenses: (eventId: number) => `expenses:${eventId}`,
  pendingBalances: (eventId: number) => `pending-balances:${eventId}`,
  accountStatement: (inscriptionId: number) => `statement:${inscriptionId}`,
  schedule: (eventId: number) => `schedule:${eventId}`,
};

export async function getTotalPendingMutationsCount(): Promise<number> {
  const [transportCount, actionCount] = await Promise.all([
    offlineDb.pendingTransportMutations.count(),
    offlineDb.pendingOfflineActions.count(),
  ]);
  return transportCount + actionCount;
}

export async function upsertPendingTransportMutation(
  mutation: Omit<PendingTransportMutation, "id">
): Promise<void> {
  const existing = await offlineDb.pendingTransportMutations
    .where("inscripcion_id")
    .equals(mutation.inscripcion_id)
    .toArray();

  if (existing.length > 0) {
    const keepId = existing[0].id!;
    if (existing.length > 1) {
      await offlineDb.pendingTransportMutations.bulkDelete(
        existing.slice(1).map((item) => item.id!).filter(Boolean)
      );
    }
    await offlineDb.pendingTransportMutations.put({
      ...mutation,
      id: keepId,
    });
  } else {
    await offlineDb.pendingTransportMutations.add(mutation);
  }
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes("failed to fetch") ||
      msg.includes("networkerror") ||
      msg.includes("network request failed") ||
      msg.includes("load failed")
    );
  }
  return false;
}
