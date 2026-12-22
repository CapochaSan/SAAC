import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import { formatDateAR, formatDNI } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { SamiCandidateDTO } from "@/types/saac";

export interface ImportarDesdeSamiModalProps {
  open: boolean;
  onClose: () => void;
  eventId: number | null;
  eventName?: string;
}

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

function candidateKey(c: SamiCandidateDTO): string {
  return c.samiPersonaId || c.dni || c.nombreCompleto;
}

export function ImportarDesdeSamiModal({
  open,
  onClose,
  eventId,
  eventName,
}: ImportarDesdeSamiModalProps) {
  const queryClient = useQueryClient();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [edadMin, setEdadMin] = useState("");
  const [edadMax, setEdadMax] = useState("");
  const [role, setRole] = useState<"Acampante" | "Profe">("Acampante");

  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<SamiCandidateDTO[]>([]);
  const [omitidosSinDni, setOmitidosSinDni] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchCandidates = useCallback(async () => {
    if (!open || !eventId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await saacApi.listSamiCandidates(eventId, {
        q: debouncedSearch || undefined,
        edadMin: edadMin.trim() || undefined,
        edadMax: edadMax.trim() || undefined,
      });
      setCandidates(res.items);
      setOmitidosSinDni(res.omitidosSinDni);
      // Keep only selections that are still available and not already enrolled
      const availableKeys = new Set(
        res.items
          .filter((i) => !i.yaInscriptoEnEvento)
          .map((i) => candidateKey(i))
      );
      setSelectedKeys((prev) => {
        const next = new Set<string>();
        prev.forEach((key) => {
          if (availableKeys.has(key)) next.add(key);
        });
        return next;
      });
    } catch (err) {
      setCandidates([]);
      setOmitidosSinDni(0);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No se pudo consultar el padrón de SAMI."
      );
    } finally {
      setLoading(false);
    }
  }, [open, eventId, debouncedSearch, edadMin, edadMax]);

  useEffect(() => {
    void fetchCandidates();
  }, [fetchCandidates]);

  useEffect(() => {
    if (!open) {
      setSelectedKeys(new Set());
      setErrorMsg(null);
    }
  }, [open]);

  const availableCandidates = useMemo(
    () => candidates.filter((c) => !c.yaInscriptoEnEvento),
    [candidates]
  );

  const allAvailableSelected =
    availableCandidates.length > 0 &&
    availableCandidates.every((c) => selectedKeys.has(candidateKey(c)));

  const toggleSelectAllAvailable = () => {
    if (allAvailableSelected) {
      setSelectedKeys(new Set());
      return;
    }
    setSelectedKeys(new Set(availableCandidates.map((c) => candidateKey(c))));
  };

  const toggleCandidate = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleImport = async () => {
    if (!eventId || selectedKeys.size === 0) return;
    const selectedPersonas = availableCandidates.filter((c) =>
      selectedKeys.has(candidateKey(c))
    );
    if (selectedPersonas.length === 0) return;

    setImporting(true);
    try {
      const res = await saacApi.importFromSami(eventId, {
        role,
        personas: selectedPersonas.map((p) => ({
          samiPersonaId: p.samiPersonaId,
          dni: p.dni,
          nombreCompleto: p.nombreCompleto,
          fechaNacimiento: p.fechaNacimiento,
          sexo: p.sexo,
          telefono: p.telefono,
          tutorNombre: p.tutorNombre,
          tutorTelefono: p.tutorTelefono,
        })),
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-balances"] }),
        queryClient.invalidateQueries({ queryKey: ["transport"] }),
        queryClient.invalidateQueries({ queryKey: ["insurance"] }),
        queryClient.invalidateQueries({ queryKey: ["subgroups"] }),
        queryClient.invalidateQueries({ queryKey: ["medical-records"] }),
      ]);

      const suffix =
        res.yaInscriptos > 0
          ? ` (${res.yaInscriptos} ya estaban inscriptos)`
          : "";
      showSnackbar({
        message: `Se importaron ${res.creados} participantes al campamento${suffix}.`,
        tone: res.errores.length > 0 ? "warning" : "success",
      });
      onClose();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error al importar participantes desde SAMI.",
        tone: "error",
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Importar desde SAMI"
      subtitle={
        eventName
          ? `Traer personas desde el padrón de la iglesia hacia "${eventName}"`
          : "Traer personas desde el padrón de la iglesia al campamento"
      }
      maxWidthClass="md:max-w-3xl"
    >
      <div className="space-y-4">
        {/* Single-row filter bar on desktop */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o DNI..."
              className="h-10 w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 md:col-span-4">
            <input
              type="number"
              min={0}
              max={120}
              value={edadMin}
              onChange={(e) => setEdadMin(e.target.value)}
              placeholder="Edad mín."
              aria-label="Edad mínima"
              className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
            <input
              type="number"
              min={0}
              max={120}
              value={edadMax}
              onChange={(e) => setEdadMax(e.target.value)}
              placeholder="Edad máx."
              aria-label="Edad máxima"
              className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value as "Acampante" | "Profe")
              }
              aria-label="Rol y tarifa por defecto"
              className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 outline-none transition focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <option value="Acampante">Acampante (Tarifa base)</option>
              <option value="Profe">Profe (Tarifa profe)</option>
            </select>
          </div>
        </div>

        {/* Non-blocking omitidosSinDni notice */}
        {!loading && !errorMsg && omitidosSinDni > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Se omitieron <strong>{omitidosSinDni}</strong> persona
              {omitidosSinDni === 1 ? "" : "s"} en SAMI por no tener DNI cargado.
            </span>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-stone-800">
          <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
            {loading
              ? "Consultando SAMI..."
              : `${candidates.length} resultado${candidates.length === 1 ? "" : "s"} · ${availableCandidates.length} disponible${availableCandidates.length === 1 ? "" : "s"}`}
          </span>

          <button
            type="button"
            disabled={loading || availableCandidates.length === 0}
            onClick={toggleSelectAllAvailable}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <Check className="h-3.5 w-3.5" />
            {allAvailableSelected
              ? "Deseleccionar todos"
              : "Seleccionar todos los disponibles"}
          </button>
        </div>

        {/* Candidates list */}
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
                    onClick={() => void fetchCandidates()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 dark:border-rose-800 dark:bg-stone-900 dark:text-rose-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reintentar
                  </button>
                </div>
              </div>
            </div>
          ) : candidates.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 py-10 text-center dark:border-stone-800">
              <Users className="mb-2 h-6 w-6 text-stone-400" />
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                No se encontraron candidatos con esos filtros
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                Probá ajustando la búsqueda o el rango de edad.
              </p>
            </div>
          ) : (
            candidates.map((c) => {
              const disabled = c.yaInscriptoEnEvento;
              const key = candidateKey(c);
              const checked = selectedKeys.has(key);
              const age = calcAge(c.fechaNacimiento);

              return (
                <label
                  key={key}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition",
                    disabled
                      ? "cursor-not-allowed border-stone-200/70 bg-stone-50/70 opacity-65 dark:border-stone-800/70 dark:bg-stone-900/40"
                      : checked
                        ? "border-pine-500 bg-pine-50/60 dark:border-pine-700 dark:bg-pine-950/30"
                        : "border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900/60 dark:hover:border-stone-700"
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() => toggleCandidate(key)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500 disabled:cursor-not-allowed"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                          {c.nombreCompleto}
                        </span>
                        {c.sexo && (
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                            {c.sexo}
                          </span>
                        )}
                        {!c.dni && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                            Sin DNI
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        <span>{c.dni ? `DNI ${formatDNI(c.dni)}` : "DNI pendiente"}</span>
                        {c.fechaNacimiento && (
                          <span>
                            {age !== null ? `${age} años · ` : ""}
                            {formatDateAR(c.fechaNacimiento)}
                          </span>
                        )}
                        {c.tutorNombre && (
                          <span className="truncate">
                            Tutor: {c.tutorNombre}
                            {c.tutorTelefono ? ` (${c.tutorTelefono})` : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {disabled && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                      <UserCheck className="h-3 w-3" />
                      Ya inscripto
                    </span>
                  )}
                </label>
              );
            })
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2 border-t border-stone-200/80 pt-3 dark:border-stone-800">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={importing || selectedKeys.size === 0 || !eventId}
            onClick={() => void handleImport()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {importing && <Loader2 className="h-4 w-4 animate-spin" />}
            Importar {selectedKeys.size} seleccionado
            {selectedKeys.size === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
