import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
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

type FilterMode = "ALL" | "NEW_ONLY" | "EXISTING_ONLY";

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

export function EnviarASamiModal({
  open,
  onClose,
  eventId,
  eventName,
}: EnviarASamiModalProps) {
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("ALL");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<SamiVisitantePreviewItemDTO[]>([]);
  const [omitidosSinDni, setOmitidosSinDni] = useState(0);
  const [selectedDnis, setSelectedDnis] = useState<Set<string>>(new Set());
  const [matchActions, setMatchActions] = useState<
    Record<string, "VINCULAR" | "CREAR">
  >({});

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
      setSelectedDnis(new Set());
      setMatchActions({});
      setErrorMsg(null);
    }
  }, [open]);

  const selectableItems = useMemo(
    () => items.filter((i) => i.estadoSami !== "YA_EXISTE"),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === "NEW_ONLY" && item.estadoSami === "YA_EXISTE") {
        return false;
      }
      if (filterMode === "EXISTING_ONLY" && item.estadoSami !== "YA_EXISTE") {
        return false;
      }
      if (!q) return true;
      return (
        item.nombreCompleto.toLowerCase().includes(q) ||
        item.dni.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, search]);

  const allSelectableSelected =
    selectableItems.length > 0 &&
    selectableItems.every((c) => selectedDnis.has(c.dni));

  const toggleSelectAllNew = () => {
    if (allSelectableSelected) {
      setSelectedDnis(new Set());
      return;
    }
    setSelectedDnis(new Set(selectableItems.map((c) => c.dni)));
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
    setSending(true);
    try {
      const selecciones = selectableItems
        .filter((item) => selectedDnis.has(item.dni))
        .map((item) => {
          if (item.estadoSami === "POSIBLE_COINCIDENCIA") {
            const accion = matchActions[item.dni] ?? "VINCULAR";
            return {
              dni: item.dni,
              accion,
              samiPersonaId:
                accion === "VINCULAR" ? item.samiPersonaIdSugerido : null,
            };
          }
          return { dni: item.dni, accion: "CREAR" as const };
        });

      const res = await saacApi.syncVisitantesToSami(eventId, { selecciones });
      const parts: string[] = [];
      parts.push(`Se crearon ${res.creadosComoVisitante} visitantes`);
      if ((res.vinculados ?? 0) > 0) {
        parts.push(`se vincularon ${res.vinculados} con DNI`);
      }
      if (res.yaExistianPorDni > 0) {
        parts.push(`${res.yaExistianPorDni} ya existían`);
      }
      showSnackbar({
        message: `${parts.join(", ")} en SAMI.`,
        tone: res.omitidos > 0 ? "warning" : "success",
      });
      onClose();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error al enviar visitantes hacia SAMI.",
        tone: "error",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Enviar nuevos a SAMI (Visitantes)"
      subtitle={
        eventName
          ? `Sincronizar acampantes de "${eventName}" con el padrón de SAMI`
          : "Sincronizar acampantes nuevos como Visitantes en SAMI"
      }
      maxWidthClass="md:max-w-3xl"
    >
      <div className="space-y-4">
        {/* Search + quick filter */}
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o DNI..."
              className="h-10 w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1 dark:border-stone-800 dark:bg-stone-900">
            {(
              [
                { id: "ALL", label: "Todos" },
                { id: "NEW_ONLY", label: "Solo nuevos en SAMI" },
                { id: "EXISTING_ONLY", label: "Ya existen en SAMI" },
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

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-stone-800">
          <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
            {loading
              ? "Comparando padrón con SAMI..."
              : `${selectableItems.length} por sincronizar · ${items.length - selectableItems.length} ya en SAMI`}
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
              : "Seleccionar todos los nuevos"}
          </button>
        </div>

        {/* List */}
        <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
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
              const disabled = item.estadoSami === "YA_EXISTE";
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

                    {disabled && (
                      <span
                        title="Ya existe en SAMI; no se modificará ni degradará su estado actual en la iglesia."
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                      >
                        <UserCheck className="h-3 w-3" />
                        Ya en SAMI (sin cambios)
                      </span>
                    )}
                  </div>

                  {isPossible && checked && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-7">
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
                        Vincular y completar DNI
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
                        Crear como nuevo
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-stone-200/80 pt-3 dark:border-stone-800">
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={sending || selectedDnis.size === 0 || !eventId}
            onClick={() => void handleSend()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Enviar {selectedDnis.size} como Visitante
            {selectedDnis.size === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
