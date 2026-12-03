import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BedDouble, Search, Trophy, User, X } from "lucide-react";
import {
  useEventEnrollmentsQuery,
  useSubgroupsQuery,
} from "@/hooks/useSaacQueries";
import { useDebounce } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface GlobalResult {
  id: string;
  category: "Participante" | "Equipo" | "Habitación";
  title: string;
  subtitle: string;
  onSelect: () => void;
}

/**
 * Cmd+K / Ctrl+K Global Command Search across DNI, Name, Team, and Room.
 * Uses exclusive glassmorphism backdrop behind a 100% solid modal panel.
 */
export function GlobalSearchModal() {
  const {
    globalSearchOpen,
    setGlobalSearchOpen,
    activeEventId,
    setActiveSection,
    openQuickMedical,
  } = useAppStore();

  const [query, setQuery] = useState("");
  const debounced = useDebounce(query, 200);

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const { data: teams } = useSubgroupsQuery(activeEventId, "EQUIPO_COMPETICION");
  const { data: rooms } = useSubgroupsQuery(activeEventId, "HABITACION");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setGlobalSearchOpen(!globalSearchOpen);
      } else if (event.key === "Escape" && globalSearchOpen) {
        setGlobalSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [globalSearchOpen, setGlobalSearchOpen]);

  useEffect(() => {
    if (!globalSearchOpen) setQuery("");
  }, [globalSearchOpen]);

  const results = useMemo<GlobalResult[]>(() => {
    const needle = debounced.trim().toLowerCase();
    if (!needle) return [];

    const matches: GlobalResult[] = [];

    for (const enr of enrollments) {
      const name = enr.persona?.nombre_completo ?? "";
      const dni = enr.persona?.dni ?? "";
      if (
        name.toLowerCase().includes(needle) ||
        dni.toLowerCase().includes(needle)
      ) {
        matches.push({
          id: `enr-${enr.id}`,
          category: "Participante",
          title: name || `Inscripción #${enr.id}`,
          subtitle: `DNI ${dni} · ${enr.rol_evento} · ${enr.estado_pago}`,
          onSelect: () => {
            setGlobalSearchOpen(false);
            openQuickMedical(enr.id);
          },
        });
      }
    }

    for (const group of teams?.grupos ?? []) {
      const memberHit = group.integrantes.some((m) =>
        m.nombre_completo.toLowerCase().includes(needle)
      );
      if (
        group.nombre_grupo.toLowerCase().includes(needle) ||
        memberHit
      ) {
        matches.push({
          id: `team-${group.nombre_grupo}`,
          category: "Equipo",
          title: group.nombre_grupo,
          subtitle: `${group.total_integrantes} integrantes · M:${group.cantidad_masculino} / F:${group.cantidad_femenino}`,
          onSelect: () => {
            setGlobalSearchOpen(false);
            setActiveSection("subgroups");
          },
        });
      }
    }

    for (const room of rooms?.grupos ?? []) {
      const memberHit = room.integrantes.some((m) =>
        m.nombre_completo.toLowerCase().includes(needle)
      );
      if (
        room.nombre_grupo.toLowerCase().includes(needle) ||
        memberHit
      ) {
        matches.push({
          id: `room-${room.nombre_grupo}`,
          category: "Habitación",
          title: room.nombre_grupo,
          subtitle: `${room.total_integrantes}${
            room.cupo_maximo ? `/${room.cupo_maximo}` : ""
          } camas · Sexo ${room.sexo_permitido ?? "-"}`,
          onSelect: () => {
            setGlobalSearchOpen(false);
            setActiveSection("subgroups");
          },
        });
      }
    }

    return matches.slice(0, 12);
  }, [
    debounced,
    enrollments,
    openQuickMedical,
    rooms?.grupos,
    setActiveSection,
    setGlobalSearchOpen,
    teams?.grupos,
  ]);

  const renderCategoryIcon = (cat: GlobalResult["category"]) => {
    if (cat === "Equipo") return <Trophy className="h-4 w-4 text-amber-600" />;
    if (cat === "Habitación")
      return <BedDouble className="h-4 w-4 text-pine-600" />;
    return <User className="h-4 w-4 text-terracotta-500" />;
  };

  return (
    <AnimatePresence>
      {globalSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Buscador Global"
        >
          {/* Exclusive glassmorphism backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGlobalSearchOpen(false)}
            className="fixed inset-0 bg-stone-950/40 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-surface-light shadow-xl dark:border-stone-800 dark:bg-surface-dark"
          >
            <div className="flex items-center gap-3 border-b border-stone-200 px-4 py-3.5 dark:border-stone-800">
              <Search className="h-5 w-5 text-stone-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por DNI, Nombre, Equipo o Habitación..."
                className="flex-1 bg-transparent text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none dark:text-stone-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <kbd className="hidden rounded-md border border-stone-200 bg-surface-subtle px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 dark:border-stone-700 dark:bg-surface-darkSubtle sm:inline-block">
                ESC
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {!query.trim() ? (
                <div className="px-3 py-8 text-center text-xs text-stone-500 dark:text-stone-400">
                  Escribí un nombre, número de DNI, equipo (ej.{" "}
                  <strong>Equipo 1</strong>) o dormitorio para saltar directo.
                </div>
              ) : results.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-stone-500 dark:text-stone-400">
                  No encontramos resultados para &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <ul className="space-y-1">
                  {results.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={item.onSelect}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-subtle dark:hover:bg-surface-darkSubtle"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-subtle dark:bg-surface-darkSubtle">
                            {renderCategoryIcon(item.category)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                              {item.title}
                            </p>
                            <p className="truncate text-xs text-stone-500 dark:text-stone-400">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <StatusBadge
                          label={item.category}
                          variant={
                            item.category === "Equipo"
                              ? "warning"
                              : item.category === "Habitación"
                              ? "pine"
                              : "neutral"
                          }
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
