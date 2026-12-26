import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import { formatDateAR, formatDNI } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  SamiCandidateDTO,
  SamiFiltrosDisponiblesDTO,
} from "@/types/saac";

export interface ImportarDesdeSamiModalProps {
  open: boolean;
  onClose: () => void;
  eventId: number | null;
  eventName?: string;
}

type DisponibilidadFilter =
  | "ALL"
  | "AVAILABLE_ONLY"
  | "WITH_DNI"
  | "WITHOUT_DNI";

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
  const [sexoFilter, setSexoFilter] = useState<"" | "F" | "M">("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [ministerioFilter, setMinisterioFilter] = useState("");
  const [celulaFilter, setCelulaFilter] = useState("");
  const [disponibilidadFilter, setDisponibilidadFilter] =
    useState<DisponibilidadFilter>("ALL");
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [role, setRole] = useState<"Acampante" | "Profe">("Acampante");

  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<SamiCandidateDTO[]>([]);
  const [filtrosDisponibles, setFiltrosDisponibles] =
    useState<SamiFiltrosDisponiblesDTO | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim().toLowerCase());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchCandidates = useCallback(async () => {
    if (!open || !eventId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await saacApi.listSamiCandidates(eventId);
      setCandidates(res.items);
      setFiltrosDisponibles(res.filtrosDisponibles ?? null);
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
      setFiltrosDisponibles(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No se pudo consultar el padrón de SAMI."
      );
    } finally {
      setLoading(false);
    }
  }, [open, eventId]);

  useEffect(() => {
    void fetchCandidates();
  }, [fetchCandidates]);

  useEffect(() => {
    if (!open) {
      setSelectedKeys(new Set());
      setErrorMsg(null);
    }
  }, [open]);

  const ministeriosOptions = useMemo(() => {
    if (filtrosDisponibles?.ministerios?.length) {
      return filtrosDisponibles.ministerios;
    }
    const map = new Map<string, string>();
    candidates.forEach((c) => {
      (c.ministerios ?? []).forEach((m) => map.set(m.id, m.nombre));
    });
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [candidates, filtrosDisponibles]);

  const celulasOptions = useMemo(() => {
    if (filtrosDisponibles?.celulas?.length) {
      return filtrosDisponibles.celulas;
    }
    const map = new Map<string, string>();
    candidates.forEach((c) => {
      if (c.celula) map.set(c.celula.id, c.celula.nombre);
    });
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [candidates, filtrosDisponibles]);

  const estadosOptions = useMemo(() => {
    if (filtrosDisponibles?.estados?.length) {
      return filtrosDisponibles.estados;
    }
    const set = new Set<string>();
    candidates.forEach((c) => {
      if (c.estadoEclesiastico) set.add(c.estadoEclesiastico);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
  }, [candidates, filtrosDisponibles]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      edadMin.trim() ||
      edadMax.trim() ||
      sexoFilter ||
      estadoFilter ||
      ministerioFilter ||
      celulaFilter ||
      disponibilidadFilter !== "ALL"
  );

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setEdadMin("");
    setEdadMax("");
    setSexoFilter("");
    setEstadoFilter("");
    setMinisterioFilter("");
    setCelulaFilter("");
    setDisponibilidadFilter("ALL");
  };

  const filteredCandidates = useMemo(() => {
    const minAge = edadMin.trim() !== "" ? Number(edadMin) : null;
    const maxAge = edadMax.trim() !== "" ? Number(edadMax) : null;

    return candidates.filter((c) => {
      if (debouncedSearch) {
        const nameMatch = c.nombreCompleto
          .toLowerCase()
          .includes(debouncedSearch);
        const dniMatch = (c.dni ?? "").toLowerCase().includes(debouncedSearch);
        if (!nameMatch && !dniMatch) return false;
      }

      if (minAge !== null || maxAge !== null) {
        const age = c.edad ?? calcAge(c.fechaNacimiento);
        if (age === null) return false;
        if (minAge !== null && !Number.isNaN(minAge) && age < minAge) {
          return false;
        }
        if (maxAge !== null && !Number.isNaN(maxAge) && age > maxAge) {
          return false;
        }
      }

      if (sexoFilter && (c.sexo ?? "").toUpperCase() !== sexoFilter) {
        return false;
      }

      if (estadoFilter && c.estadoEclesiastico !== estadoFilter) {
        return false;
      }

      if (
        ministerioFilter &&
        !(c.ministerios ?? []).some((m) => m.id === ministerioFilter)
      ) {
        return false;
      }

      if (celulaFilter && c.celula?.id !== celulaFilter) {
        return false;
      }

      if (disponibilidadFilter === "AVAILABLE_ONLY" && c.yaInscriptoEnEvento) {
        return false;
      }
      if (disponibilidadFilter === "WITH_DNI" && !c.dni) {
        return false;
      }
      if (disponibilidadFilter === "WITHOUT_DNI" && Boolean(c.dni)) {
        return false;
      }

      return true;
    });
  }, [
    candidates,
    debouncedSearch,
    edadMin,
    edadMax,
    sexoFilter,
    estadoFilter,
    ministerioFilter,
    celulaFilter,
    disponibilidadFilter,
  ]);

  const visibleAvailableCandidates = useMemo(
    () => filteredCandidates.filter((c) => !c.yaInscriptoEnEvento),
    [filteredCandidates]
  );

  const allVisibleAvailableSelected =
    visibleAvailableCandidates.length > 0 &&
    visibleAvailableCandidates.every((c) => selectedKeys.has(candidateKey(c)));

  const toggleSelectAllAvailable = () => {
    const visibleKeys = visibleAvailableCandidates.map((c) => candidateKey(c));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleAvailableSelected) {
        visibleKeys.forEach((k) => next.delete(k));
      } else {
        visibleKeys.forEach((k) => next.add(k));
      }
      return next;
    });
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
    const selectedPersonas = candidates.filter(
      (c) => !c.yaInscriptoEnEvento && selectedKeys.has(candidateKey(c))
    );
    if (selectedPersonas.length === 0) return;

    setImporting(true);
    try {
      const res = await saacApi.importFromSami(eventId, {
        role,
        personas: selectedPersonas.map((p) => ({
          samiPersonaId: p.samiPersonaId,
          dni: p.dni ?? null,
          nombre: p.nombre ?? null,
          apellido: p.apellido ?? null,
          nombreCompleto: p.nombreCompleto,
          fechaNacimiento: p.fechaNacimiento,
          sexo: p.sexo,
          telefono: p.telefono,
          domicilio: p.domicilio ?? null,
          tutorNombre: p.tutorNombre,
          telefonoEmergencia: p.telefonoEmergencia ?? p.tutorTelefono ?? null,
          tutorTelefono: p.tutorTelefono ?? p.telefonoEmergencia ?? null,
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
      maxWidthClass="md:max-w-4xl"
    >
      <div className="space-y-3.5">
        {/* Top bar: search + role + toggle filters */}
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

          <div className="md:col-span-4">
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

          <div className="flex items-center gap-2 md:col-span-3 md:justify-end">
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={cn(
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition md:flex-none",
                filtersExpanded
                  ? "border-pine-500 bg-pine-50/70 text-pine-800 dark:border-pine-700 dark:bg-pine-950/30 dark:text-pine-300"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              )}
            >
              <Filter className="h-3.5 w-3.5" />
              Filtros
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-600 transition hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                title="Limpiar filtros"
              >
                <X className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
        </div>

        {/* Collapsible compact filter grid */}
        {filtersExpanded && (
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-stone-200/80 bg-stone-50/60 p-3 dark:border-stone-800 dark:bg-stone-900/40 md:grid-cols-6">
            <input
              type="number"
              min={0}
              max={120}
              value={edadMin}
              onChange={(e) => setEdadMin(e.target.value)}
              placeholder="Edad mín."
              aria-label="Edad mínima"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
            <input
              type="number"
              min={0}
              max={120}
              value={edadMax}
              onChange={(e) => setEdadMax(e.target.value)}
              placeholder="Edad máx."
              aria-label="Edad máxima"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
            <select
              value={sexoFilter}
              onChange={(e) =>
                setSexoFilter(e.target.value as "" | "F" | "M")
              }
              aria-label="Filtrar por sexo"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <option value="">Sexo: Todos</option>
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
            </select>
            <select
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value)}
              aria-label="Filtrar por estado eclesiástico"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <option value="">Estado: Todos</option>
              {estadosOptions.map((est) => (
                <option key={est} value={est}>
                  {est}
                </option>
              ))}
            </select>
            <select
              value={ministerioFilter}
              onChange={(e) => setMinisterioFilter(e.target.value)}
              aria-label="Filtrar por ministerio"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <option value="">Ministerio: Todos</option>
              {ministeriosOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
            <select
              value={celulaFilter}
              onChange={(e) => setCelulaFilter(e.target.value)}
              aria-label="Filtrar por célula"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <option value="">Célula: Todas</option>
              {celulasOptions.map((cel) => (
                <option key={cel.id} value={cel.id}>
                  {cel.nombre}
                </option>
              ))}
            </select>
            <select
              value={disponibilidadFilter}
              onChange={(e) =>
                setDisponibilidadFilter(e.target.value as DisponibilidadFilter)
              }
              aria-label="Filtrar por disponibilidad"
              className="col-span-2 h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 md:col-span-6"
            >
              <option value="ALL">Disponibilidad: Todos</option>
              <option value="AVAILABLE_ONLY">
                Solo disponibles (no inscriptos)
              </option>
              <option value="WITH_DNI">Con DNI cargado</option>
              <option value="WITHOUT_DNI">Sin DNI cargado</option>
            </select>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-stone-800">
          <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
            {loading
              ? "Consultando SAMI..."
              : `${filteredCandidates.length} resultado${filteredCandidates.length === 1 ? "" : "s"} · ${visibleAvailableCandidates.length} disponible${visibleAvailableCandidates.length === 1 ? "" : "s"}`}
          </span>

          <button
            type="button"
            disabled={loading || visibleAvailableCandidates.length === 0}
            onClick={toggleSelectAllAvailable}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <Check className="h-3.5 w-3.5" />
            {allVisibleAvailableSelected
              ? "Deseleccionar visibles"
              : "Seleccionar todos los disponibles"}
          </button>
        </div>

        {/* Candidates list */}
        <div className="max-h-[38vh] space-y-2 overflow-y-auto pr-1">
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
          ) : filteredCandidates.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 py-10 text-center dark:border-stone-800">
              <Users className="mb-2 h-6 w-6 text-stone-400" />
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                No se encontraron candidatos con esos filtros
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 text-xs font-semibold text-pine-600 hover:underline dark:text-pine-400"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : (
            filteredCandidates.map((c) => {
              const disabled = c.yaInscriptoEnEvento;
              const key = candidateKey(c);
              const checked = selectedKeys.has(key);
              const age = c.edad ?? calcAge(c.fechaNacimiento);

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
                        {c.estadoEclesiastico && (
                          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                            {c.estadoEclesiastico}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                        <span>{c.dni ? `DNI ${formatDNI(c.dni)}` : "DNI pendiente"}</span>
                        {(age !== null || c.fechaNacimiento) && (
                          <span>
                            {age !== null ? `${age} años` : ""}
                            {age !== null && c.fechaNacimiento ? " · " : ""}
                            {c.fechaNacimiento
                              ? formatDateAR(c.fechaNacimiento)
                              : ""}
                          </span>
                        )}
                        {c.celula && <span>Célula: {c.celula.nombre}</span>}
                        {(c.ministerios ?? []).length > 0 && (
                          <span className="truncate">
                            Min.:{" "}
                            {(c.ministerios ?? []).map((m) => m.nombre).join(", ")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {disabled && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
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
