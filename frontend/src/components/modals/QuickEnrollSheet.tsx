import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
} from "@/lib/db";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { RolEvento, Sexo } from "@/types/saac";

const EVENT_ROLES: RolEvento[] = [
  "Acampante",
  "Profe",
  "Cocina",
  "Recreacion",
  "Predicador",
  "Niño",
  "Organizador",
];

export function QuickEnrollSheet() {
  const {
    activeEventId,
    isOnline,
    quickEnrollOpen,
    setQuickEnrollOpen,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [apellido, setApellido] = useState("");
  const [nombre, setNombre] = useState("");
  const [dni, setDni] = useState("");
  const [fechaNac, setFechaNac] = useState("2011-01-01");
  const [sexo, setSexo] = useState<Sexo>("F");
  const [rolEvento, setRolEvento] = useState<RolEvento>("Acampante");
  const [tutorNombre, setTutorNombre] = useState("");
  const [tutorTelefono, setTutorTelefono] = useState("");
  const [vaIda, setVaIda] = useState(true);
  const [vaVuelta, setVaVuelta] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId) return;

    setSaving(true);
    const fullNombre = `${apellido.trim()} ${nombre.trim()}`.trim();
    const enrollPayload = {
      evento_id: activeEventId,
      persona: {
        dni: dni.trim(),
        apellido: apellido.trim(),
        nombre: nombre.trim(),
        nombre_completo: fullNombre,
        fecha_nacimiento: fechaNac,
        sexo,
        tutor_nombre: tutorNombre.trim() || undefined,
        tutor_telefono: tutorTelefono.trim() || undefined,
      },
      rol_evento: rolEvento,
      va_colectivo_ida: vaIda,
      va_colectivo_vuelta: vaVuelta,
    };

    const queueOfflineEnroll = async () => {
      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId,
        type: "ENROLLMENT_CREATE",
        payload: enrollPayload,
        label: `Inscripción: ${enrollPayload.persona.nombre_completo}`,
        queued_at: new Date().toISOString(),
      });

      const enrKey = cacheKeys.enrollments(activeEventId);
      const enrSnap = await offlineDb.enrollments.get(enrKey);
      const tempId = -Date.now();
      const optimisticItem = {
        id: tempId,
        persona_id: tempId,
        evento_id: activeEventId,
        rol_evento: rolEvento,
        estado_inscripcion: "Pendiente" as const,
        estado_pago: "SIN_SALDO_A_FAVOR" as const,
        tarifa_asignada: "0.00",
        va_colectivo_ida: vaIda,
        va_colectivo_vuelta: vaVuelta,
        persona: {
          id: tempId,
          dni: dni.trim(),
          apellido: apellido.trim(),
          nombre: nombre.trim(),
          nombre_completo: fullNombre,
          fecha_nacimiento: fechaNac,
          sexo,
          tutor_nombre: tutorNombre.trim() || null,
          tutor_telefono: tutorTelefono.trim() || null,
        },
      };
      const nextList = [optimisticItem, ...(enrSnap?.data ?? [])];
      await offlineDb.enrollments.put({
        key: enrKey,
        evento_id: activeEventId,
        updated_at: new Date().toISOString(),
        data: nextList,
      });
      queryClient.setQueryData(["enrollments", activeEventId], nextList);

      setPendingMutationsCount(await getTotalPendingMutationsCount());
      showSnackbar({
        message: `${fullNombre} guardado sin conexión (se sincronizará al volver la señal).`,
        tone: "warning",
      });
      setApellido("");
      setNombre("");
      setDni("");
      setTutorNombre("");
      setTutorTelefono("");
      setQuickEnrollOpen(false);
    };

    try {
      if (!isOnline) {
        await queueOfflineEnroll();
        return;
      }

      await saacApi.createEnrollment(enrollPayload);

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["enrollments", activeEventId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["transport", activeEventId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["medical-records", activeEventId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["financial-summary", activeEventId],
        }),
      ]);

      showSnackbar({
        message: `${fullNombre} inscripto en el campamento.`,
        tone: "success",
      });
      setApellido("");
      setNombre("");
      setDni("");
      setTutorNombre("");
      setTutorTelefono("");
      setQuickEnrollOpen(false);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineEnroll();
        return;
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo completar la inscripción.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={quickEnrollOpen}
      onClose={() => !saving && setQuickEnrollOpen(false)}
      title="Inscribir Participante"
      subtitle="Alta rápida en el campamento activo (deduplica automáticamente por DNI)"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Apellido *
            </label>
            <input
              type="text"
              required
              minLength={1}
              value={apellido}
              onChange={(e) => setApellido(e.target.value)}
              placeholder="Ej. Gómez"
              className="h-11 w-full min-w-0 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Nombre *
            </label>
            <input
              type="text"
              required
              minLength={1}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Martina"
              className="h-11 w-full min-w-0 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              DNI *
            </label>
            <input
              type="text"
              required
              minLength={6}
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              placeholder="Ej. 48123456"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Fecha Nacimiento *
            </label>
            <input
              type="date"
              required
              value={fechaNac}
              onChange={(e) => setFechaNac(e.target.value)}
              className="ios-date-input h-11 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Sexo *
            </label>
            <select
              value={sexo}
              onChange={(e) => setSexo(e.target.value as Sexo)}
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            >
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
              <option value="O">Otro (O)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Rol en el Evento *
            </label>
            <select
              value={rolEvento}
              onChange={(e) => setRolEvento(e.target.value as RolEvento)}
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            >
              {EVENT_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Tutor / Contacto Emergencia
            </label>
            <input
              type="text"
              value={tutorNombre}
              onChange={(e) => setTutorNombre(e.target.value)}
              placeholder="Nombre del padre/madre"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Teléfono Emergencia
            </label>
            <input
              type="tel"
              value={tutorTelefono}
              onChange={(e) => setTutorTelefono(e.target.value)}
              placeholder="+54 9 ..."
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 rounded-xl border border-stone-200 bg-surface-subtle px-3.5 py-2.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
            <input
              type="checkbox"
              checked={vaIda}
              onChange={(e) => setVaIda(e.target.checked)}
              className="h-4 w-4 accent-pine-600"
            />
            Viaja en Colectivo (Ida)
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
            <input
              type="checkbox"
              checked={vaVuelta}
              onChange={(e) => setVaVuelta(e.target.checked)}
              className="h-4 w-4 accent-pine-600"
            />
            Viaja en Colectivo (Vuelta)
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setQuickEnrollOpen(false)}
            className="h-11 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !activeEventId}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            {saving ? "Inscribiendo..." : "Inscribir"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
