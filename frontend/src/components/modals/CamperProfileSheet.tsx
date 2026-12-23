import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  Bus,
  Copy,
  FileText,
  HeartPulse,
  Link2,
  Phone,
  Printer,
  Receipt,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { CamperInstallmentSection } from "@/components/finance/CamperInstallmentSection";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PaymentStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useAccountStatementQuery,
  useMedicalRecordsQuery,
  useSubgroupsQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatARS, formatDateAR, formatDNI, toNumber } from "@/lib/format";
import { canAccessFinance, canAccessHealth, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { EnrollmentDTO, TipoGrupo } from "@/types/saac";

interface CamperProfileSheetProps {
  enrollment: EnrollmentDTO | null;
  eventId: number | null;
  onClose: () => void;
  onEditCamper?: (enr: EnrollmentDTO) => void;
}

type ProfileTab = "datos" | "salud" | "cuenta";

export function CamperProfileSheet({
  enrollment,
  eventId,
  onClose,
  onEditCamper,
}: CamperProfileSheetProps) {
  const roles = useEffectiveRoles();
  const canEditFinance = canAccessFinance(roles);
  const canReadHealth = canAccessHealth(roles);
  const { openQuickMedical, openQuickPayment } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [tab, setTab] = useState<ProfileTab>("datos");
  const [openReceiptId, setOpenReceiptId] = useState<number | null>(null);

  const inscripcionId = enrollment?.id ?? null;

  const { data: statement } = useAccountStatementQuery(
    tab === "cuenta" ? inscripcionId : null
  );
  const { data: medicalData } = useMedicalRecordsQuery(
    eventId,
    Boolean(enrollment && canReadHealth && tab === "salud")
  );

  const { data: eqGroups } = useSubgroupsQuery(
    eventId,
    "EQUIPO_COMPETICION" as TipoGrupo
  );
  const { data: habGroups } = useSubgroupsQuery(
    eventId,
    "HABITACION" as TipoGrupo
  );
  const { data: devGroups } = useSubgroupsQuery(
    eventId,
    "DEVOCIONAL" as TipoGrupo
  );
  const { data: srvGroups } = useSubgroupsQuery(
    eventId,
    "CUADRANTE_SERVICIO" as TipoGrupo
  );

  const { data: vehicles = [] } = useQuery({
    queryKey: ["transport-vehicles", eventId],
    enabled: Boolean(eventId && enrollment && tab === "datos"),
    queryFn: () => saacApi.listTransportVehicles(eventId!),
  });

  if (!enrollment || !eventId) return null;

  const person = enrollment.persona;
  const isAbsent = enrollment.estado_inscripcion === "Cancelada";
  const hasRealDni = Boolean(
    person?.dni && !person.dni.startsWith("SAMI-")
  );
  const isSamiLinked = Boolean(
    (person as { sami_persona_id?: string | null } | undefined)
      ?.sami_persona_id || person?.dni?.startsWith("SAMI-")
  );

  const findGroupName = (
    grupos: Array<{
      nombre_grupo: string;
      integrantes: Array<{ inscripcion_id: number }>;
    }> = []
  ) =>
    grupos.find((g) =>
      g.integrantes.some((m) => m.inscripcion_id === enrollment.id)
    )?.nombre_grupo ?? "Sin asignar";

  const transportIda = vehicles.find((v) =>
    v.pasajeros.some(
      (p) => p.inscripcion_id === enrollment.id && p.tramo === "IDA"
    )
  );
  const transportVuelta = vehicles.find((v) =>
    v.pasajeros.some(
      (p) => p.inscripcion_id === enrollment.id && p.tramo === "VUELTA"
    )
  );

  const medRecord = medicalData?.items.find(
    (m) => m.inscripcion_id === enrollment.id
  )?.ficha_medica;

  const handleCopyWhatsApp = async (
    monto: string,
    descripcion: string,
    fecha: string,
    saldoFaltante: string
  ) => {
    setOpenReceiptId(null);
    const text = [
      `✅ *Comprobante de Pago - Iglesia Río de Vida (Río II)*`,
      `👤 Participante: ${person?.nombre_completo ?? "Participante"}`,
      `💵 Monto abonado: ${formatARS(monto)}`,
      `📝 Concepto: ${descripcion}`,
      `📅 Fecha: ${formatDateAR(fecha)}`,
      `💳 Saldo restante: ${formatARS(saldoFaltante)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showSnackbar({
        message: "Resumen copiado al portapapeles para WhatsApp.",
        tone: "success",
      });
    } catch {
      showSnackbar({
        message: "No se pudo copiar al portapapeles.",
        tone: "error",
      });
    }
  };

  return (
    <BottomSheet
      open={Boolean(enrollment)}
      onClose={onClose}
      title={person?.nombre_completo ?? `Inscripción #${enrollment.id}`}
      subtitle={`${enrollment.rol_evento} · ${
        hasRealDni ? `DNI ${formatDNI(person?.dni ?? "")}` : "Sin DNI"
      }`}
      maxWidthClass="md:max-w-3xl"
    >
      <div className="space-y-4">
        {/* Profile Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-800 dark:bg-surface-darkSubtle">
          {(
            [
              { id: "datos", label: "Datos y Logística", icon: User },
              { id: "salud", label: "Salud y Contacto", icon: HeartPulse },
              { id: "cuenta", label: "Cuenta y Financiación", icon: Wallet },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition",
                  tab === t.id
                    ? "bg-white text-pine-700 shadow-sm dark:bg-stone-800 dark:text-pine-300"
                    : "text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: DATOS Y LOGÍSTICA */}
        {tab === "datos" && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200/80 p-4 dark:border-stone-800 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-stone-500">DNI</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {hasRealDni ? formatDNI(person?.dni ?? "") : "Sin DNI"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Fecha de nacimiento</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {person?.fecha_nacimiento
                    ? formatDateAR(person.fecha_nacimiento)
                    : "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Sexo / Rol</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {person?.sexo ?? "-"} · {enrollment.rol_evento}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Estado</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    label={isAbsent ? "No asiste" : "Asiste"}
                    variant={isAbsent ? "danger" : "pine"}
                  />
                  <StatusBadge
                    label={isSamiLinked ? "Vinculado SAMI" : "Sin vínculo SAMI"}
                    variant={isSamiLinked ? "pine" : "neutral"}
                    icon={<Link2 className="h-3 w-3" />}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-stone-200/80 p-4 dark:border-stone-800">
              <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                <Users className="h-3.5 w-3.5" />
                Grupos Asignados
              </h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] text-stone-500">Equipo</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {findGroupName(eqGroups?.grupos)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">Habitación</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {findGroupName(habGroups?.grupos)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">Devocional</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {findGroupName(devGroups?.grupos)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">Servicio</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {findGroupName(srvGroups?.grupos)}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-stone-200/80 p-4 dark:border-stone-800">
              <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                <Bus className="h-3.5 w-3.5" />
                Transporte
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] text-stone-500">Tramo IDA</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {transportIda ? transportIda.nombre : "Sin vehículo asignado"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">Tramo VUELTA</p>
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {transportVuelta
                      ? transportVuelta.nombre
                      : "Sin vehículo asignado"}
                  </p>
                </div>
              </div>
            </div>

            {onEditCamper && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditCamper(enrollment);
                  }}
                  className="h-9 rounded-xl border border-stone-200 px-4 text-xs font-bold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  Editar datos personales
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SALUD Y CONTACTO */}
        {tab === "salud" && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200/80 p-4 dark:border-stone-800 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-stone-500">Tutor / Responsable</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {medRecord?.tutor_nombre ?? person?.tutor_nombre ?? "Sin cargar"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">
                  Teléfono de emergencia
                </p>
                {medRecord?.tutor_telefono_emergencia ||
                person?.tutor_telefono ? (
                  <a
                    href={`tel:${
                      medRecord?.tutor_telefono_emergencia ??
                      person?.tutor_telefono
                    }`}
                    className="inline-flex items-center gap-1 font-bold text-pine-700 hover:underline dark:text-pine-300"
                  >
                    <Phone className="h-3 w-3" />
                    {medRecord?.tutor_telefono_emergencia ??
                      person?.tutor_telefono}
                  </a>
                ) : (
                  <p className="text-stone-400">Sin cargar</p>
                )}
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Grupo sanguíneo</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {medRecord?.grupo_sanguineo ?? "S/D"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Obra Social</p>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {medRecord?.obra_social ?? "Sin cargar"}
                  {medRecord?.numero_afiliado
                    ? ` (${medRecord.numero_afiliado})`
                    : ""}
                </p>
              </div>
            </div>

            {canReadHealth ? (
              <div className="space-y-2 rounded-2xl border border-stone-200/80 p-4 dark:border-stone-800">
                <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  Alergias y Restricciones
                </h4>
                <p>
                  <strong>Alergias:</strong>{" "}
                  {medRecord?.alergias ?? "Ninguna registrada"}
                </p>
                <p>
                  <strong>Restricciones alimentarias:</strong>{" "}
                  {medRecord?.restricciones_alimentarias ?? "Ninguna"}
                </p>
                <p>
                  <strong>Menú especial:</strong>{" "}
                  {medRecord?.menu_especial ?? "Estándar"}
                </p>
                {medRecord?.observaciones_medicas && (
                  <p>
                    <strong>Observaciones:</strong>{" "}
                    {medRecord.observaciones_medicas}
                  </p>
                )}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openQuickMedical(enrollment.id);
                    }}
                    className="h-9 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700"
                  >
                    Abrir / Editar Ficha Médica
                  </button>
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-xs text-stone-500 dark:border-stone-800">
                No tenés permisos para ver detalles clínicos completos.
              </p>
            )}
          </div>
        )}

        {/* TAB 3: CUENTA Y FINANCIACIÓN */}
        {tab === "cuenta" && (
          <div className="space-y-4">
            {statement ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-surface-subtle p-4 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <div>
                    <p className="text-xs font-semibold text-stone-500">
                      Saldo Faltante
                    </p>
                    <p
                      className={cn(
                        "text-2xl font-extrabold",
                        toNumber(statement.saldo_faltante) <= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-terracotta-600 dark:text-orange-400"
                      )}
                    >
                      {formatARS(statement.saldo_faltante)}
                    </p>
                  </div>
                  <PaymentStatusBadge status={statement.estado_pago} />
                </div>

                {canEditFinance && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openQuickPayment(enrollment.id);
                    }}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
                  >
                    <Banknote className="h-4 w-4" />
                    + Registrar Movimiento
                  </button>
                )}

                <CamperInstallmentSection
                  eventId={eventId}
                  inscripcionId={enrollment.id}
                  canEdit={canEditFinance}
                />

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                    Historial de Movimientos ({statement.movimientos.length})
                  </h4>
                  {statement.movimientos.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-400 dark:border-stone-800">
                      Sin movimientos acreditados todavía.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {statement.movimientos.map((mov) => (
                        <li
                          key={`${mov.tipo}-${mov.movimiento_id}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/80 px-3 py-2.5 text-xs dark:border-stone-800"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-stone-900 dark:text-stone-100">
                              {mov.descripcion}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {formatDateAR(mov.fecha)}
                              {mov.comprobante
                                ? ` · Comp: ${mov.comprobante}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                              +{formatARS(mov.monto)}
                            </span>
                            {mov.tipo === "PAGO_DIRECTO" &&
                              mov.movimiento_id > 0 && (
                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenReceiptId((prev) =>
                                        prev === mov.movimiento_id
                                          ? null
                                          : mov.movimiento_id
                                      )
                                    }
                                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-semibold text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                                  >
                                    <Printer className="h-3 w-3" />
                                    Comprobante / Ticket
                                  </button>
                                  {openReceiptId === mov.movimiento_id && (
                                    <div className="absolute right-0 top-8 z-30 w-48 rounded-xl border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenReceiptId(null);
                                          void saacApi.downloadPaymentReceipt(
                                            mov.movimiento_id,
                                            "a4"
                                          );
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                                      >
                                        <FileText className="h-3.5 w-3.5 text-red-600" />
                                        Descargar PDF (A4)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenReceiptId(null);
                                          void saacApi.downloadPaymentReceipt(
                                            mov.movimiento_id,
                                            "80mm"
                                          );
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                                      >
                                        <Receipt className="h-3.5 w-3.5 text-pine-600" />
                                        Ticket 80mm (PDF)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleCopyWhatsApp(
                                            String(mov.monto),
                                            mov.descripcion,
                                            mov.fecha,
                                            String(statement.saldo_faltante)
                                          )
                                        }
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                        Copiar para WhatsApp
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-xs text-stone-400">
                Cargando cuenta corriente...
              </p>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
