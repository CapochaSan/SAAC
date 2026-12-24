import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Bus,
  Copy,
  Edit3,
  FileText,
  HeartPulse,
  Link2,
  MessageCircle,
  Phone,
  PhoneCall,
  Printer,
  Receipt,
  ShieldAlert,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { CamperInstallmentSection } from "@/components/finance/CamperInstallmentSection";
import {
  ActionBottomSheet,
  type ActionSheetItem,
} from "@/components/mobile/ActionBottomSheet";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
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

interface CamperProfilePageProps {
  eventId: number;
  enrollmentId: number;
  enrollment: EnrollmentDTO | null;
  isLoading: boolean;
  onBack: () => void;
  onEditCamper?: (enr: EnrollmentDTO) => void;
}

type ProfileTab = "datos" | "salud" | "cuenta";

function calcAge(fechaNac?: string | null): number | null {
  if (!fechaNac) return null;
  const dob = new Date(fechaNac);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function normalizePhoneDigits(phone?: string | null): string {
  return (phone ?? "").replace(/\D/g, "");
}

function buildWhatsAppUrl(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 7) return null;
  const normalized =
    digits.length === 10 && !digits.startsWith("54")
      ? `549${digits}`
      : digits;
  return `https://wa.me/${normalized}`;
}

export function CamperProfilePage({
  eventId,
  enrollmentId,
  enrollment,
  isLoading,
  onBack,
  onEditCamper,
}: CamperProfilePageProps) {
  const roles = useEffectiveRoles();
  const canEditFinance = canAccessFinance(roles);
  const canReadHealth = canAccessHealth(roles);
  const { openQuickMedical, openQuickPayment, activeCamperInitialTab } =
    useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [tab, setTab] = useState<ProfileTab>(activeCamperInitialTab ?? "datos");
  const [openReceiptId, setOpenReceiptId] = useState<number | null>(null);
  const [tutorSheetOpen, setTutorSheetOpen] = useState(false);

  useEffect(() => {
    setTab(activeCamperInitialTab ?? "datos");
  }, [enrollmentId, activeCamperInitialTab]);

  const { data: statement, isLoading: statementLoading } =
    useAccountStatementQuery(tab === "cuenta" ? enrollmentId : null);
  const { data: medicalData } = useMedicalRecordsQuery(
    eventId,
    Boolean(enrollment && canReadHealth)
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
    queryFn: () => saacApi.listTransportVehicles(eventId),
  });

  if (isLoading && !enrollment) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-pine-700 dark:text-stone-400 dark:hover:text-pine-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a Campamentistas
        </button>

        <Card className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2.5">
              <Skeleton className="h-7 w-64" />
              <div className="flex gap-2">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-28" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-10 w-28" />
              <Skeleton className="h-10 w-32" />
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </Card>
          <Card className="space-y-3 p-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </Card>
        </div>
      </div>
    );
  }

  if (!enrollment) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-pine-700 dark:text-stone-400 dark:hover:text-pine-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a Campamentistas
        </button>
        <Card className="p-8 text-center">
          <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
            No se encontró el campamentista (#{enrollmentId}).
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Es posible que haya sido eliminado o pertenezca a otro campamento.
          </p>
        </Card>
      </div>
    );
  }

  const person = enrollment.persona;
  const isAbsent = enrollment.estado_inscripcion === "Cancelada";
  const hasRealDni = Boolean(person?.dni && !person.dni.startsWith("SAMI-"));
  const isSamiLinked = Boolean(
    (person as { sami_persona_id?: string | null } | undefined)
      ?.sami_persona_id || person?.dni?.startsWith("SAMI-")
  );
  const age = calcAge(person?.fecha_nacimiento);

  const findGroupName = (
    grupos: Array<{
      nombre_grupo: string;
      integrantes: Array<{ inscripcion_id: number }>;
    }> = []
  ) =>
    grupos.find((g) =>
      g.integrantes.some((m) => m.inscripcion_id === enrollment.id)
    )?.nombre_grupo ?? null;

  const teamName = findGroupName(eqGroups?.grupos);
  const roomName = findGroupName(habGroups?.grupos);
  const devName = findGroupName(devGroups?.grupos);
  const srvName = findGroupName(srvGroups?.grupos);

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

  const tutorName =
    (medRecord?.tutor_nombre ?? person?.tutor_nombre)?.trim() || null;
  const tutorPhone =
    (medRecord?.tutor_telefono_emergencia ?? person?.tutor_telefono)?.trim() ||
    null;
  const rawPersonalPhone = person?.telefono?.trim() || null;
  const personalPhone =
    rawPersonalPhone &&
    normalizePhoneDigits(rawPersonalPhone).length >= 7 &&
    (!tutorPhone ||
      normalizePhoneDigits(rawPersonalPhone) !==
        normalizePhoneDigits(tutorPhone))
      ? rawPersonalPhone
      : null;

  const personalWhatsAppUrl = buildWhatsAppUrl(personalPhone);
  const tutorWhatsAppUrl = buildWhatsAppUrl(tutorPhone);

  const hasPersonalAndTutor = Boolean(personalWhatsAppUrl && tutorPhone);
  const hasOnlyTutor = Boolean(!personalWhatsAppUrl && tutorPhone);

  const tutorSheetActions: ActionSheetItem[] = [
    ...(tutorPhone
      ? [
          {
            id: "call-tutor",
            label: "Llamar al tutor",
            description: tutorPhone,
            icon: PhoneCall,
            tone: "pine" as const,
            onClick: () => {
              window.location.href = `tel:${tutorPhone}`;
            },
          },
        ]
      : []),
    ...(tutorWhatsAppUrl
      ? [
          {
            id: "wa-tutor",
            label: "WhatsApp al tutor",
            description: tutorName
              ? `Enviar mensaje a ${tutorName}`
              : tutorPhone ?? undefined,
            icon: MessageCircle,
            tone: "pine" as const,
            onClick: () => {
              window.open(tutorWhatsAppUrl, "_blank", "noopener,noreferrer");
            },
          },
        ]
      : []),
    {
      id: "go-health",
      label: "Ver ficha médica (Salud)",
      description: "Ir a alergias, obra social y contacto de emergencia",
      icon: HeartPulse,
      tone: "default",
      onClick: () => {
        setTab("salud");
      },
    },
  ];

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
    <div>
      <SwipeableTabPager
        ariaLabel="Secciones de la ficha"
        activeTabId={tab}
        onTabChange={setTab}
        headerSlot={
          <div className="space-y-2.5 pb-2 md:space-y-4 md:pb-0">
            {/* Back navigation */}
            <div>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-stone-600 transition hover:text-pine-700 dark:text-stone-400 dark:hover:text-pine-300 md:min-h-0"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                Volver a Campamentistas
              </button>
            </div>

            {/* SAMI-style Header Card */}
            <Card className="p-3.5 md:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:gap-4">
                <div className="min-w-0 space-y-1.5 md:space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                    <h1 className="text-[18px] font-extrabold tracking-tight text-stone-900 dark:text-stone-100 md:text-2xl">
                      {person?.nombre_completo ?? `Inscripción #${enrollment.id}`}
                    </h1>
                    <StatusBadge label={enrollment.rol_evento} variant="neutral" />
                    <StatusBadge
                      label={isAbsent ? "No asiste" : "Asiste"}
                      variant={isAbsent ? "danger" : "pine"}
                    />
                    <span className="hidden sm:inline-flex">
                      <StatusBadge
                        label={isSamiLinked ? "Vinculado SAMI" : "Sin vínculo SAMI"}
                        variant={isSamiLinked ? "pine" : "neutral"}
                        icon={<Link2 className="h-3 w-3" />}
                      />
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400 md:gap-2">
                    <span className="inline-flex items-center rounded-lg bg-surface-subtle px-2 py-0.5 font-semibold tabular-nums dark:bg-surface-darkSubtle md:px-2.5 md:py-1">
                      {hasRealDni ? `DNI ${formatDNI(person?.dni ?? "")}` : "Sin DNI"}
                    </span>
                    {age !== null && (
                      <span className="inline-flex items-center rounded-lg bg-surface-subtle px-2 py-0.5 font-semibold tabular-nums dark:bg-surface-darkSubtle md:px-2.5 md:py-1">
                        {age} años
                      </span>
                    )}
                    {teamName && (
                      <span className="inline-flex items-center rounded-lg bg-surface-subtle px-2 py-0.5 font-semibold dark:bg-surface-darkSubtle md:px-2.5 md:py-1">
                        Equipo: {teamName}
                      </span>
                    )}
                    {roomName && (
                      <span className="hidden items-center rounded-lg bg-surface-subtle px-2.5 py-1 font-semibold dark:bg-surface-darkSubtle sm:inline-flex">
                        Habitación: {roomName}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className={cn(
                    "grid gap-2 sm:flex sm:flex-row sm:items-center",
                    hasOnlyTutor ? "grid-cols-[auto_1fr]" : "grid-cols-2"
                  )}
                >
                  {hasPersonalAndTutor && personalWhatsAppUrl && (
                    <>
                      <a
                        href={personalWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="WhatsApp del campamentista"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 md:h-10 md:px-4"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        <span>WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setTutorSheetOpen(true)}
                        aria-label="Contacto de emergencia o tutor"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text)] transition hover:bg-[var(--surface-subtle)] md:h-10 md:px-3.5"
                      >
                        <ShieldAlert className="h-4 w-4 shrink-0 text-terracotta-500" strokeWidth={1.75} />
                        <span>Tutor</span>
                      </button>
                    </>
                  )}
                  {!hasPersonalAndTutor && personalWhatsAppUrl && (
                    <a
                      href={personalWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="WhatsApp del campamentista"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 md:h-10 md:px-4"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  {hasOnlyTutor && (
                    <button
                      type="button"
                      onClick={() => setTutorSheetOpen(true)}
                      aria-label="Contacto de emergencia o tutor"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text)] transition hover:bg-[var(--surface-subtle)] md:h-10 md:px-4"
                    >
                      <PhoneCall className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-300" strokeWidth={1.75} />
                      <span>Emergencia / Tutor</span>
                    </button>
                  )}
                  {onEditCamper && (
                    <button
                      type="button"
                      onClick={() => onEditCamper(enrollment)}
                      className={cn(
                        "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-pine-600 px-3 text-xs font-bold text-white transition hover:bg-pine-700 md:h-10 md:px-4",
                        hasPersonalAndTutor && "col-span-2 sm:col-auto",
                        !personalWhatsAppUrl && !tutorPhone && "col-span-2 sm:col-auto"
                      )}
                    >
                      <Edit3 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>Editar datos</span>
                    </button>
                  )}
                </div>
              </div>
            </Card>
          </div>
        }
        tabs={[
          {
            id: "datos",
            label: "Datos y Logística",
            shortLabel: "Datos",
            icon: <User className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
            render: () => (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="space-y-4 p-5 text-xs">
            <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-stone-500">
              <User className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              Datos personales y contacto
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-stone-500">DNI</p>
                <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                  {hasRealDni ? formatDNI(person?.dni ?? "") : "Sin DNI"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">
                  Fecha de nacimiento / Edad
                </p>
                <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                  {person?.fecha_nacimiento
                    ? `${formatDateAR(person.fecha_nacimiento)}${
                        age !== null ? ` (${age} años)` : ""
                      }`
                    : "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">Sexo / Rol</p>
                <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                  {person?.sexo ?? "-"} · {enrollment.rol_evento}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">
                  {personalPhone
                    ? "Teléfono personal"
                    : "Contacto de emergencia / Tutor"}
                </p>
                {personalPhone ? (
                  <a
                    href={`tel:${personalPhone}`}
                    className="mt-0.5 inline-flex items-center gap-1 font-bold tabular-nums text-pine-700 hover:underline dark:text-pine-300"
                  >
                    <Phone className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {personalPhone}
                  </a>
                ) : tutorPhone ? (
                  <button
                    type="button"
                    onClick={() => setTutorSheetOpen(true)}
                    className="mt-0.5 inline-flex items-center gap-1 text-left font-bold tabular-nums text-pine-700 hover:underline dark:text-pine-300"
                  >
                    <PhoneCall className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>
                      {tutorName ? `${tutorName} · ` : ""}
                      {tutorPhone}
                    </span>
                  </button>
                ) : (
                  <p className="mt-0.5 text-stone-400">Sin teléfono</p>
                )}
              </div>
              {person?.direccion && (
                <div className="sm:col-span-2">
                  <p className="text-[11px] text-stone-500">Dirección</p>
                  <p className="mt-0.5 font-semibold text-stone-800 dark:text-stone-200">
                    {person.direccion}
                  </p>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-[11px] text-stone-500">Vínculo con SAMI</p>
                <div className="mt-1">
                  <StatusBadge
                    label={
                      isSamiLinked
                        ? "Sincronizado con SAMI"
                        : "Sin vínculo con SAMI"
                    }
                    variant={isSamiLinked ? "pine" : "neutral"}
                    icon={<Link2 className="h-3 w-3" />}
                  />
                </div>
              </div>
            </div>
          </Card>

          <div className="space-y-4">
            <Card className="space-y-3 p-5 text-xs">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-stone-500">
                <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                Grupos asignados
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Equipo</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {teamName ?? "Sin asignar"}
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Habitación</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {roomName ?? "Sin asignar"}
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Devocional</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {devName ?? "Sin asignar"}
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Servicio</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {srvName ?? "Sin asignar"}
                  </p>
                </div>
              </div>
            </Card>

            <Card className="space-y-3 p-5 text-xs">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-stone-500">
                <Bus className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                Transporte
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Tramo IDA</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {transportIda
                      ? transportIda.nombre
                      : "Sin vehículo asignado"}
                  </p>
                  {transportIda?.responsable_nombre && (
                    <p className="mt-1 text-[11px] text-stone-500">
                      Resp: {transportIda.responsable_nombre}
                      {transportIda.responsable_telefono
                        ? ` (${transportIda.responsable_telefono})`
                        : ""}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                  <p className="text-[11px] text-stone-500">Tramo VUELTA</p>
                  <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                    {transportVuelta
                      ? transportVuelta.nombre
                      : "Sin vehículo asignado"}
                  </p>
                  {transportVuelta?.responsable_nombre && (
                    <p className="mt-1 text-[11px] text-stone-500">
                      Resp: {transportVuelta.responsable_nombre}
                      {transportVuelta.responsable_telefono
                        ? ` (${transportVuelta.responsable_telefono})`
                        : ""}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>
            ),
          },
          {
            id: "salud",
            label: "Salud y Contacto",
            shortLabel: "Salud",
            icon: <HeartPulse className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
            render: () => (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
          <Card className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-stone-500">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Ficha médica
              </h3>
              {canReadHealth && (
                <button
                  type="button"
                  onClick={() => openQuickMedical(enrollment.id)}
                  className="h-8 rounded-lg bg-pine-600 px-3 text-[11px] font-bold text-white hover:bg-pine-700"
                >
                  Editar Ficha Médica
                </button>
              )}
            </div>

            {canReadHealth ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] text-stone-500">Obra Social</p>
                    <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                      {medRecord?.obra_social ??
                        enrollment.obra_social ??
                        "Sin cargar"}
                      {medRecord?.numero_afiliado
                        ? ` (${medRecord.numero_afiliado})`
                        : ""}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">
                      Grupo sanguíneo
                    </p>
                    <p className="mt-0.5 font-bold text-stone-900 dark:text-stone-100">
                      {medRecord?.grupo_sanguineo ??
                        enrollment.grupo_sanguineo ??
                        "S/D"}
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">Alergias</p>
                  <p className="mt-0.5 font-semibold text-stone-800 dark:text-stone-200">
                    {medRecord?.alergias ??
                      enrollment.alergias_condiciones ??
                      "Ninguna registrada"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-stone-500">
                    Restricciones alimentarias / Menú especial
                  </p>
                  <p className="mt-0.5 font-semibold text-stone-800 dark:text-stone-200">
                    {medRecord?.restricciones_alimentarias ??
                      enrollment.restriccion_alimentaria ??
                      "Ninguna"}
                    {medRecord?.menu_especial
                      ? ` · Menú: ${medRecord.menu_especial}`
                      : ""}
                  </p>
                </div>
                {medRecord?.observaciones_medicas && (
                  <div>
                    <p className="text-[11px] text-stone-500">
                      Medicación / Observaciones
                    </p>
                    <p className="mt-0.5 font-semibold text-stone-800 dark:text-stone-200">
                      {medRecord.observaciones_medicas}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-xs text-stone-500 dark:border-stone-800">
                No tenés permisos para ver detalles clínicos completos.
              </p>
            )}
          </Card>

          <Card className="space-y-4 p-5">
            <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-stone-500">
              <Phone className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              Contacto de emergencia / Tutor
            </h3>
            <div className="space-y-3">
              <div>
                <p className="text-[11px] text-stone-500">
                  Tutor / Responsable
                </p>
                <p className="mt-0.5 text-sm font-bold text-stone-900 dark:text-stone-100">
                  {medRecord?.tutor_nombre ??
                    person?.tutor_nombre ??
                    "Sin cargar"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-stone-500">
                  Teléfono de emergencia
                </p>
                {tutorPhone ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <a
                      href={`tel:${tutorPhone}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-bold tabular-nums text-stone-800 hover:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                    >
                      <Phone className="h-3.5 w-3.5 text-pine-600" strokeWidth={1.75} />
                      {tutorPhone}
                    </a>
                    {tutorWhatsAppUrl && (
                      <a
                        href={tutorWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Enviar WhatsApp al tutor
                      </a>
                    )}
                  </div>
                ) : (
                  <p className="mt-0.5 text-stone-400">Sin cargar</p>
                )}
              </div>
            </div>
          </Card>
        </div>
            ),
          },
          {
            id: "cuenta",
            label: "Cuenta y Financiación",
            shortLabel: "Cuenta",
            icon: <Wallet className="h-4 w-4 shrink-0" strokeWidth={1.75} />,
            render: () => (
        <div className="space-y-4">
          {statementLoading && !statement ? (
            <Card className="space-y-3 p-5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </Card>
          ) : statement ? (
            <>
              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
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
                  <div className="flex flex-wrap items-center gap-2">
                    <PaymentStatusBadge status={statement.estado_pago} />
                    {canEditFinance && (
                      <button
                        type="button"
                        onClick={() => openQuickPayment(enrollment.id)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
                      >
                        <Banknote className="h-4 w-4" />+ Registrar Pago / Venta /
                        Ofrenda
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                  <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                    <p className="text-[11px] text-stone-500">Tarifa</p>
                    <p className="mt-0.5 font-extrabold text-stone-900 dark:text-stone-100">
                      {formatARS(statement.tarifa_asignada)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                    <p className="text-[11px] text-stone-500">Pagos directos</p>
                    <p className="mt-0.5 font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatARS(statement.total_pagos_directos)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                    <p className="text-[11px] text-stone-500">Ventas</p>
                    <p className="mt-0.5 font-extrabold text-stone-900 dark:text-stone-100">
                      {formatARS(statement.total_credito_ventas)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200/70 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                    <p className="text-[11px] text-stone-500">Ofrendas</p>
                    <p className="mt-0.5 font-extrabold text-stone-900 dark:text-stone-100">
                      {formatARS(statement.total_subsidio_ofrendas)}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-stone-500">
                    <span>Cobertura de tarifa</span>
                    <span>
                      {Math.min(
                        100,
                        Math.round(toNumber(statement.porcentaje_cubierto))
                      )}
                      %
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                    <div
                      className="h-full rounded-full bg-pine-600 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(0, toNumber(statement.porcentaje_cubierto))
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </Card>

              <Card className="p-5">
                <CamperInstallmentSection
                  eventId={eventId}
                  inscripcionId={enrollment.id}
                  canEdit={canEditFinance}
                />
              </Card>

              <Card className="p-5">
                <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-stone-500">
                  Historial de Movimientos ({statement.movimientos.length})
                </h4>
                {statement.movimientos.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-200 py-5 text-center text-xs text-stone-400 dark:border-stone-800">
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
              </Card>
            </>
          ) : (
            <Card className="p-6 text-center text-xs text-stone-400">
              No se pudo cargar la cuenta corriente.
            </Card>
          )}
        </div>
            ),
          },
        ]}
      />

      <ActionBottomSheet
        open={tutorSheetOpen}
        allowDesktop
        onClose={() => setTutorSheetOpen(false)}
        title="Contacto de Emergencia / Tutor"
        subtitle={
          [tutorName, tutorPhone].filter(Boolean).join(" · ") || undefined
        }
        actions={tutorSheetActions}
      />
    </div>
  );
}
