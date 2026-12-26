import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Send,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import { formatDateAR, formatDNI } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { SamiVisitantePreviewItemDTO } from "@/types/saac";

export interface EnviarASamiModalProps {
  open: boolean;
  onClose: () => void;
  eventId: number | null;
  eventName?: string;
}

type ActionFilterMode = "ALL" | "TO_LINK" | "NEW_VISITORS" | "SYNCED";

function calcAge(birthISO?: string | null): number | null {
  if (!birthISO) return null;
  const dob = new Date(`${birthISO}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

const SYNC_FIELD_OPTIONS: Array<{ key: string; label: string; defaultChecked: boolean }> = [
  { key: "nombreApellido", label: "Nombre y Apellido", defaultChecked: false },
  { key: "fechaNacimiento", label: "Fecha de nacimiento", defaultChecked: true },
  { key: "sexo", label: "Sexo", defaultChecked: true },
  { key: "telefono", label: "Teléfono personal", defaultChecked: true },
  { key: "domicilio", label: "Domicilio", defaultChecked: true },
  { key: "tutorNombre", label: "Padre / Madre / Tutor", defaultChecked: true },
  { key: "telefonoEmergencia", label: "Teléfono de emergencia (Tutor)", defaultChecked: true },
];

export function EnviarASamiModal({
  open,
  onClose,
  eventId,
  eventName,
}: EnviarASamiModalProps) {
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<ActionFilterMode>("ALL");
  const [sexFilter, setSexFilter] = useState<"ALL" | "F" | "M">("ALL");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [ageRange, setAgeRange] = useState<
    "ALL" | "0-12" | "13-17" | "18-29" | "30+"
  >("ALL");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [registerParticipations, setRegisterParticipations] = useState(true);
  const [registeringOnly, setRegisteringOnly] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<SamiVisitantePreviewItemDTO[]>([]);
  const [omitidosSinDni, setOmitidosSinDni] = useState(0);
  const [selectedDnis, setSelectedDnis] = useState<Set<string>>(new Set());
  const [matchActions, setMatchActions] = useState<
    Record<string, "VINCULAR" | "CREAR">
  >({});
  const [fieldsToSync, setFieldsToSync] = useState<Set<string>>(
    () => new Set(SYNC_FIELD_OPTIONS.filter((f) => f.defaultChecked).map((f) => f.key))
  );
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);
  const [diffExpanded, setDiffExpanded] = useState(false);

  const fetchPreview = useCallback(async () => {
    if (!open || !eventId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await saacApi.getSamiVisitantesPreview(eventId);
      setItems(res.items);
      setOmitidosSinDni(res.omitidosSinDni);
      const selectable = res.items.filter((i) => i.estadoSami !== "YA_EXISTE");
      setSelectedDnis(new Set(selectable.map((i) => i.dni)));
      const defaultActions: Record<string, "VINCULAR" | "CREAR"> = {};
      for (const item of res.items) {
        if (item.estadoSami === "POSIBLE_COINCIDENCIA") {
          defaultActions[item.dni] = "VINCULAR";
        }
      }
      setMatchActions(defaultActions);
    } catch (err) {
      setItems([]);
      setOmitidosSinDni(0);
      setSelectedDnis(new Set());
      setMatchActions({});
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No se pudo consultar SAMI para previsualizar los visitantes."
      );
    } finally {
      setLoading(false);
    }
  }, [open, eventId]);

  useEffect(() => {
    void fetchPreview();
  }, [fetchPreview]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      setFilterMode("ALL");
      setSexFilter("ALL");
      setRoleFilter("ALL");
      setAgeRange("ALL");
      setSelectedDnis(new Set());
      setMatchActions({});
      setAllowOverwrite(false);
      setOverwriteConfirmed(false);
      setDiffExpanded(false);
      setErrorMsg(null);
    }
  }, [open]);

  const toggleFieldToSync = (key: string) => {
    setFieldsToSync((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setOverwriteConfirmed(false);
  };

  const availableRoles = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.rolEvento) set.add(item.rolEvento);
    }
    return Array.from(set).sort();
  }, [items]);

  const selectableItems = useMemo(
    () =>
      items.filter(
        (i) =>
          i.estadoSami !== "YA_EXISTE" ||
          allowOverwrite ||
          (i.samiCurrentData != null)
      ),
    [items, allowOverwrite]
  );

  const activeConflicts = useMemo(() => {
    if (!allowOverwrite) return [];
    const list: Array<{
      dni: string;
      nombreCompleto: string;
      changes: Array<{ field: string; label: string; samiValue: string; saacValue: string }>;
    }> = [];
    for (const item of items) {
      if (!selectedDnis.has(item.dni)) continue;
      if (item.estadoSami === "NUEVO") continue;
      if (item.estadoSami === "POSIBLE_COINCIDENCIA" && (matchActions[item.dni] ?? "VINCULAR") === "CREAR") {
        continue;
      }
      const matched = (item.conflicts ?? []).filter((c) => fieldsToSync.has(c.field));
      if (matched.length > 0) {
        list.push({
          dni: item.dni,
          nombreCompleto: item.nombreCompleto,
          changes: matched,
        });
      }
    }
    return list;
  }, [allowOverwrite, items, selectedDnis, matchActions, fieldsToSync]);

  const getEffectiveAction = useCallback(
    (item: SamiVisitantePreviewItemDTO): "SYNCED" | "VINCULAR" | "CREAR" => {
      if (item.estadoSami === "YA_EXISTE") return "SYNCED";
      if (item.estadoSami === "POSIBLE_COINCIDENCIA") {
        return matchActions[item.dni] ?? "VINCULAR";
      }
      return "CREAR";
    },
    [matchActions]
  );

  const counts = useMemo(() => {
    let toLink = 0;
    let newVisitors = 0;
    let synced = 0;
    for (const item of items) {
      const eff = getEffectiveAction(item);
      if (eff === "SYNCED") synced++;
      else if (eff === "VINCULAR") toLink++;
      else newVisitors++;
    }
    return { toLink, newVisitors, synced };
  }, [items, getEffectiveAction]);

  const selectedSummary = useMemo(() => {
    let links = 0;
    let creates = 0;
    let updates = 0;
    for (const item of selectableItems) {
      if (!selectedDnis.has(item.dni)) continue;
      const eff = getEffectiveAction(item);
      if (eff === "VINCULAR") links++;
      else if (eff === "SYNCED") updates++;
      else creates++;
    }
    return { links, creates, updates, total: links + creates + updates };
  }, [selectableItems, selectedDnis, getEffectiveAction]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const eff = getEffectiveAction(item);
      if (filterMode === "TO_LINK" && eff !== "VINCULAR") return false;
      if (filterMode === "NEW_VISITORS" && eff !== "CREAR") return false;
      if (filterMode === "SYNCED" && eff !== "SYNCED") return false;
      if (sexFilter !== "ALL" && item.sexo !== sexFilter) return false;
      if (roleFilter !== "ALL" && item.rolEvento !== roleFilter) return false;
      if (ageRange !== "ALL") {
        const age = item.edad;
        if (age == null) return false;
        if (ageRange === "0-12" && (age < 0 || age > 12)) return false;
        if (ageRange === "13-17" && (age < 13 || age > 17)) return false;
        if (ageRange === "18-29" && (age < 18 || age > 29)) return false;
        if (ageRange === "30+" && age < 30) return false;
      }
      if (!q) return true;
      return (
        item.nombreCompleto.toLowerCase().includes(q) ||
        item.dni.toLowerCase().includes(q)
      );
    });
  }, [
    items,
    filterMode,
    sexFilter,
    roleFilter,
    ageRange,
    search,
    getEffectiveAction,
  ]);

  const filteredSelectableItems = useMemo(
    () =>
      filteredItems.filter(
        (i) =>
          i.estadoSami !== "YA_EXISTE" ||
          allowOverwrite ||
          (i.samiCurrentData != null)
      ),
    [filteredItems, allowOverwrite]
  );

  const allSelectableSelected =
    filteredSelectableItems.length > 0 &&
    filteredSelectableItems.every((c) => selectedDnis.has(c.dni));

  const toggleSelectAllNew = () => {
    if (allSelectableSelected) {
      setSelectedDnis((prev) => {
        const next = new Set(prev);
        for (const c of filteredSelectableItems) next.delete(c.dni);
        return next;
      });
      return;
    }
    setSelectedDnis((prev) => {
      const next = new Set(prev);
      for (const c of filteredSelectableItems) next.add(c.dni);
      return next;
    });
  };

  const toggleItem = (dni: string) => {
    setSelectedDnis((prev) => {
      const next = new Set(prev);
      if (next.has(dni)) {
        next.delete(dni);
      } else {
        next.add(dni);
      }
      return next;
    });
  };

  const handleSend = async () => {
    if (!eventId || selectedDnis.size === 0) return;
    if (allowOverwrite && activeConflicts.length > 0 && !overwriteConfirmed) {
      return;
    }
    setSending(true);
    try {
      const selecciones = selectableItems
        .filter((item) => selectedDnis.has(item.dni))
        .map((item) => {
          const eff = getEffectiveAction(item);
          if (eff === "VINCULAR" || eff === "SYNCED") {
            return {
              dni: item.dni,
              accion: "VINCULAR" as const,
              samiPersonaId: item.samiPersonaIdSugerido,
            };
          }
          return { dni: item.dni, accion: "CREAR" as const };
        });

      const res = await saacApi.syncVisitantesToSami(eventId, {
        selecciones,
        fieldsToSync: ["dni", ...Array.from(fieldsToSync)],
        allowOverwrite,
      });
      const parts: string[] = [];
      if ((res.vinculados ?? 0) > 0) {
        parts.push(`se vincularon ${res.vinculados} con DNI`);
      }
      if (res.creadosComoVisitante > 0) {
        parts.push(`se crearon ${res.creadosComoVisitante} visitantes`);
      }
      if (res.yaExistianPorDni > 0) {
        parts.push(`${res.yaExistianPorDni} ya existían`);
      }
      if (registerParticipations) {
        try {
          const partRes = await saacApi.registerSamiParticipations(eventId);
          const totalPart = partRes.registrados + partRes.yaRegistrados;
          if (totalPart > 0) {
            parts.push(`participación registrada para ${totalPart}`);
          }
        } catch {
          // Participaciones se pueden reintentar desde el botón dedicado
        }
      }
      showSnackbar({
        message:
          parts.length > 0
            ? `Sincronización completada: ${parts.join(", ")} en SAMI.`
            : "Sincronización con SAMI completada.",
        tone: res.omitidos > 0 ? "warning" : "success",
      });
      onClose();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error al sincronizar con SAMI.",
        tone: "error",
      });
    } finally {
      setSending(false);
    }
  };

  const primaryButtonLabel = useMemo(() => {
    const { links, creates, updates, total } = selectedSummary;
    if (total === 0) return "Sincronizar con SAMI";
    if (updates > 0 && links === 0 && creates === 0) {
      return allowOverwrite
        ? `Actualizar ${updates} en SAMI`
        : `Completar vacíos de ${updates}`;
    }
    if (links > 0 && creates > 0) {
      return `Sincronizar ${total} (${links} vincular · ${creates} nuevos)`;
    }
    if (links > 0) {
      return `Vincular y actualizar ${links} en SAMI`;
    }
    return `Crear ${creates} como Visitante${creates === 1 ? "" : "s"}`;
  }, [selectedSummary, allowOverwrite]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Sincronizar con SAMI"
      subtitle={
        eventName
          ? `Vinculá personas existentes de "${eventName}" para completar su DNI o creá visitantes nuevos`
          : "Vinculá personas existentes para completar su DNI o creá visitantes nuevos"
      }
      maxWidthClass="md:max-w-3xl"
    >
      <div className="space-y-4">
        {/* Search + action filter */}
        <div className="flex flex-col gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o DNI..."
              className="h-10 w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="Filtrar por sexo"
              value={sexFilter}
              onChange={(e) =>
                setSexFilter(e.target.value as "ALL" | "F" | "M")
              }
              className="h-9 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="ALL">Sexo: Todos</option>
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
            </select>
            <select
              aria-label="Filtrar por rol"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="ALL">Rol: Todos</option>
              {availableRoles.map((rol) => (
                <option key={rol} value={rol}>
                  {rol}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por edad"
              value={ageRange}
              onChange={(e) =>
                setAgeRange(
                  e.target.value as "ALL" | "0-12" | "13-17" | "18-29" | "30+"
                )
              }
              className="h-9 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="ALL">Edad: Todas</option>
              <option value="0-12">0–12 años</option>
              <option value="13-17">13–17 años</option>
              <option value="18-29">18–29 años</option>
              <option value="30+">30+ años</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1 dark:border-stone-800 dark:bg-stone-900">
            {(
              [
                { id: "ALL", label: `Todos (${items.length})` },
                { id: "TO_LINK", label: `Se vincularán (${counts.toLink})` },
                {
                  id: "NEW_VISITORS",
                  label: `Nuevos visitantes (${counts.newVisitors})`,
                },
                {
                  id: "SYNCED",
                  label: `Ya sincronizados (${counts.synced})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition",
                  filterMode === opt.id
                    ? "bg-white text-stone-900 shadow-sm dark:bg-stone-800 dark:text-stone-100"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Non-blocking omitidosSinDni warning */}
        {!loading && !errorMsg && omitidosSinDni > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Hay <strong>{omitidosSinDni}</strong> acampante
              {omitidosSinDni === 1 ? "" : "s"} sin DNI cargado en SAAC que no
              pueden sincronizarse con SAMI.
            </span>
          </div>
        )}

        {/* Selective fields & overwrite policy */}
        <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-stone-900/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-stone-400">
            Campos a sincronizar
          </p>
          <div className="flex flex-wrap gap-2">
            {SYNC_FIELD_OPTIONS.map((opt) => {
              const active = fieldsToSync.has(opt.key);
              return (
                <label
                  key={opt.key}
                  className={cn(
                    "inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition",
                    active
                      ? "border-pine-500 bg-pine-50 text-pine-800 dark:border-pine-700 dark:bg-pine-950/40 dark:text-pine-200"
                      : "border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleFieldToSync(opt.key)}
                    className="h-3.5 w-3.5 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
                  />
                  {opt.label}
                </label>
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
            <label
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold transition",
                !allowOverwrite
                  ? "border-pine-500 bg-white text-stone-900 dark:border-pine-700 dark:bg-stone-800 dark:text-stone-100"
                  : "border-stone-200 bg-transparent text-stone-600 dark:border-stone-700 dark:text-stone-400"
              )}
            >
              <input
                type="radio"
                name="sami-overwrite-mode"
                checked={!allowOverwrite}
                onChange={() => {
                  setAllowOverwrite(false);
                  setOverwriteConfirmed(false);
                }}
                className="h-3.5 w-3.5 text-pine-600"
              />
              Solo completar campos vacíos en SAMI
            </label>
            <label
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold transition",
                allowOverwrite
                  ? "border-amber-400 bg-amber-50/70 text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200"
                  : "border-stone-200 bg-transparent text-stone-600 dark:border-stone-700 dark:text-stone-400"
              )}
            >
              <input
                type="radio"
                name="sami-overwrite-mode"
                checked={allowOverwrite}
                onChange={() => {
                  setAllowOverwrite(true);
                  setOverwriteConfirmed(false);
                }}
                className="h-3.5 w-3.5 text-amber-600"
              />
              Permitir reemplazar datos existentes en SAMI
            </label>
          </div>
        </div>

        {/* Overwrite warning banner + expandable diff */}
        {allowOverwrite && activeConflicts.length > 0 && (
          <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Atención: Vas a reemplazar datos existentes en SAMI para{" "}
                  <strong className="tabular-nums">{activeConflicts.length}</strong>{" "}
                  persona{activeConflicts.length === 1 ? "" : "s"}.
                </p>
                <button
                  type="button"
                  onClick={() => setDiffExpanded((v) => !v)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold underline"
                >
                  {diffExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  {diffExpanded ? "Ocultar detalle de cambios" : "Ver detalle de cambios"}
                </button>
              </div>
            </div>
            {diffExpanded && (
              <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-amber-200 bg-white/80 p-2.5 text-[11px] dark:border-amber-900 dark:bg-stone-950/50">
                {activeConflicts.map((c) => (
                  <div key={c.dni} className="space-y-0.5 border-b border-amber-100 pb-1.5 last:border-b-0 last:pb-0 dark:border-amber-900/50">
                    <p className="font-bold text-stone-900 dark:text-stone-100">
                      {c.nombreCompleto}{" "}
                      <span className="font-normal tabular-nums text-stone-500">
                        (DNI {formatDNI(c.dni)})
                      </span>
                    </p>
                    {c.changes.map((ch) => (
                      <p key={ch.field} className="text-stone-700 dark:text-stone-300">
                        <span className="font-semibold">{ch.label}:</span>{" "}
                        <span className="line-through text-rose-700 dark:text-rose-400">
                          {ch.samiValue}
                        </span>{" "}
                        →{" "}
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                          {ch.saacValue}
                        </span>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <label className="flex cursor-pointer items-center gap-2 border-t border-amber-200 pt-2 text-[11px] font-semibold dark:border-amber-900">
              <input
                type="checkbox"
                checked={overwriteConfirmed}
                onChange={(e) => setOverwriteConfirmed(e.target.checked)}
                className="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              Confirmo que revisé los cambios y deseo sobrescribir estos datos en SAMI
            </label>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-stone-800">
          <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
            {loading
              ? "Comparando padrón con SAMI..."
              : `${selectedSummary.total} seleccionado${selectedSummary.total === 1 ? "" : "s"} para sincronizar`}
          </span>

          <button
            type="button"
            disabled={loading || selectableItems.length === 0}
            onClick={toggleSelectAllNew}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <Check className="h-3.5 w-3.5" />
            {allSelectableSelected
              ? "Deseleccionar todos"
              : "Seleccionar todos los disponibles"}
          </button>
        </div>

        {/* List */}
        <div className="max-h-[40vh] space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center justify-between rounded-xl border border-stone-200/80 p-3 dark:border-stone-800"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-4 w-4 rounded bg-stone-200 dark:bg-stone-800" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-44 rounded bg-stone-200 dark:bg-stone-800" />
                      <div className="h-3 w-32 rounded bg-stone-100 dark:bg-stone-800/70" />
                    </div>
                  </div>
                  <div className="h-5 w-20 rounded-full bg-stone-100 dark:bg-stone-800" />
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1 space-y-2">
                  <p className="font-semibold">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => void fetchPreview()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 dark:border-rose-800 dark:bg-stone-900 dark:text-rose-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reintentar
                  </button>
                </div>
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 py-10 text-center dark:border-stone-800">
              <Users className="mb-2 h-6 w-6 text-stone-400" />
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                No hay acampantes que coincidan con el filtro
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const disabled =
                item.estadoSami === "YA_EXISTE" &&
                !allowOverwrite &&
                item.samiCurrentData == null;
              const isPossible = item.estadoSami === "POSIBLE_COINCIDENCIA";
              const checked = selectedDnis.has(item.dni);
              const age = calcAge(item.fechaNacimiento);
              const currentAction = matchActions[item.dni] ?? "VINCULAR";

              return (
                <div
                  key={item.inscripcionId}
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5 transition",
                    disabled
                      ? "border-stone-200/70 bg-stone-50/70 opacity-65 dark:border-stone-800/70 dark:bg-stone-900/40"
                      : checked
                        ? "border-pine-500 bg-pine-50/60 dark:border-pine-700 dark:bg-pine-950/30"
                        : "border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900/60 dark:hover:border-stone-700"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label
                      className={cn(
                        "flex min-w-0 flex-1 items-start gap-3",
                        disabled ? "cursor-not-allowed" : "cursor-pointer"
                      )}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => toggleItem(item.dni)}
                        className="mt-0.5 h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500 disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                            {item.nombreCompleto}
                          </span>
                          {item.sexo && (
                            <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                              {item.sexo}
                            </span>
                          )}
                          {isPossible && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                              Posible coincidencia: {item.samiNombreSugerido}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                          <span>DNI {formatDNI(item.dni)}</span>
                          {item.fechaNacimiento && (
                            <span>
                              {age !== null ? `${age} años · ` : ""}
                              {formatDateAR(item.fechaNacimiento)}
                            </span>
                          )}
                          {item.tutorNombre && (
                            <span className="truncate">
                              Tutor: {item.tutorNombre}
                              {item.tutorTelefono
                                ? ` (${item.tutorTelefono})`
                                : ""}
                            </span>
                          )}
                        </div>
                      </div>
                    </label>

                    {item.estadoSami === "YA_EXISTE" && (
                      <span
                        title={
                          allowOverwrite
                            ? "Ya existe en SAMI; se actualizarán solo los campos seleccionados."
                            : "Ya existe en SAMI; solo se completarán campos vacíos sin alterar su estado actual."
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                      >
                        <UserCheck className="h-3 w-3" />
                        {allowOverwrite && (item.conflicts?.filter((c) => fieldsToSync.has(c.field)).length ?? 0) > 0
                          ? "Ya en SAMI (con cambios)"
                          : "Ya en SAMI"}
                      </span>
                    )}
                  </div>

                  {isPossible && checked && (
                    <div className="mt-2 space-y-1.5 pl-7">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setMatchActions((prev) => ({
                              ...prev,
                              [item.dni]: "VINCULAR",
                            }))
                          }
                          className={cn(
                            "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition",
                            currentAction === "VINCULAR"
                              ? "border-pine-600 bg-pine-600 text-white"
                              : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                          )}
                        >
                          <Link2 className="h-3 w-3" />
                          {currentAction === "VINCULAR"
                            ? "✓ Se vinculará (completar DNI)"
                            : "Vincular y completar DNI"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMatchActions((prev) => ({
                              ...prev,
                              [item.dni]: "CREAR",
                            }))
                          }
                          className={cn(
                            "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition",
                            currentAction === "CREAR"
                              ? "border-pine-600 bg-pine-600 text-white"
                              : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                          )}
                        >
                          <UserPlus className="h-3 w-3" />
                          {currentAction === "CREAR"
                            ? "✓ Crear como nuevo"
                            : "Crear como nuevo"}
                        </button>
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {currentAction === "VINCULAR"
                          ? "Al confirmar abajo, se completará su DNI en SAMI sin alterar su estado actual."
                          : "Al confirmar abajo, se creará una ficha nueva de Visitante en SAMI."}
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="space-y-3 border-t border-stone-200/80 pt-3 dark:border-stone-800">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
            <input
              type="checkbox"
              checked={registerParticipations}
              onChange={(e) => setRegisterParticipations(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
            />
            Registrar también su participación en este campamento
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {items.some((i) => i.estadoSami === "YA_EXISTE") ? (
              <button
                type="button"
                disabled={sending || registeringOnly || !eventId}
                onClick={async () => {
                  if (!eventId) return;
                  setRegisteringOnly(true);
                  try {
                    const partRes =
                      await saacApi.registerSamiParticipations(eventId);
                    const totalPart =
                      partRes.registrados + partRes.yaRegistrados;
                    showSnackbar({
                      message: `Se registró la participación de ${totalPart} personas en SAMI (${partRes.omitidosSinVinculo} omitidas por no estar vinculadas)`,
                      tone: "success",
                    });
                  } catch (err) {
                    showSnackbar({
                      message:
                        err instanceof Error
                          ? err.message
                          : "No se pudo registrar la participación en SAMI.",
                      tone: "error",
                    });
                  } finally {
                    setRegisteringOnly(false);
                  }
                }}
                className="h-10 rounded-xl border border-pine-200 bg-pine-50/70 px-3 text-xs font-semibold text-pine-700 transition hover:bg-pine-100 disabled:opacity-50 dark:border-pine-800 dark:bg-pine-950/40 dark:text-pine-300"
              >
                {registeringOnly
                  ? "Registrando..."
                  : "Registrar participación de ya sincronizados"}
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sending || registeringOnly}
                onClick={onClose}
                className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  sending ||
                  registeringOnly ||
                  selectedDnis.size === 0 ||
                  !eventId ||
                  (allowOverwrite && activeConflicts.length > 0 && !overwriteConfirmed)
                }
                onClick={() => void handleSend()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {primaryButtonLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
