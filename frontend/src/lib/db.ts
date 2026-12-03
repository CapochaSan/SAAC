import Dexie, { type Table } from "dexie";
import type {
  EnrollmentDTO,
  EventDTO,
  EventMedicalRecordsDTO,
  EventSubgroupsDTO,
  InsuranceRosterDTO,
  KitchenSummaryDTO,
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

/**
 * Offline-First IndexedDB database ("Modo Campamento" - RNF-4.2).
 * Persists Bus Rosters, Medical Records, Kitchen Summary, Insurance Roster,
 * Subgroups, Enrollments, and queued check-in mutations when offline.
 */
class SaacOfflineDB extends Dexie {
  events!: Table<EventDTO, number>;
  enrollments!: Table<CachedSnapshot<EnrollmentDTO[]>, string>;
  medicalRecords!: Table<CachedSnapshot<EventMedicalRecordsDTO>, string>;
  kitchenSummaries!: Table<CachedSnapshot<KitchenSummaryDTO>, string>;
  insuranceRosters!: Table<CachedSnapshot<InsuranceRosterDTO>, string>;
  transportRosters!: Table<CachedSnapshot<TransportRosterDTO>, string>;
  subgroups!: Table<CachedSnapshot<EventSubgroupsDTO>, string>;
  pendingTransportMutations!: Table<PendingTransportMutation, number>;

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
};
