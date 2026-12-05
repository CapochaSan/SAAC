import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Phone, ShieldCheck } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useMedicalRecordsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
} from "@/lib/db";
import { canAccessHealth, canEditHealth } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { GrupoSanguineo } from "@/types/saac";

const BLOOD_GROUPS: GrupoSanguineo[] = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
  "Desconocido",
];

export function QuickMedicalSheet() {
  const roles = useEffectiveRoles();
  const {
    activeEventId,
    isOnline,
    quickMedicalInscriptionId,
    openQuickMedical,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const canRead = canAccessHealth(roles);
  const canWrite = canEditHealth(roles);

  const { data: medicalList } = useMedicalRecordsQuery(activeEventId, canRead);
  const recordItem = medicalList?.items.find(
    (item) => item.inscripcion_id === quickMedicalInscriptionId
  );

  const [obraSocial, setObraSocial] = useState("");
  const [numeroAfiliado, setNumeroAfiliado] = useState("");
  const [grupoSanguineo, setGrupoSanguineo] = useState<string>("");
  const [alergias, setAlergias] = useState("");
  const [afeccionesCardiacas, setAfeccionesCardiacas] = useState("");
  const [afeccionesAsmaticas, setAfeccionesAsmaticas] = useState("");
  const [restriccionesAlimentarias, setRestriccionesAlimentarias] = useState("");
  const [menuEspecial, setMenuEspecial] = useState("");
  const [tutorNombre, setTutorNombre] = useState("");
  const [tutorTelefono, setTutorTelefono] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fm = recordItem?.ficha_medica;
    setObraSocial(fm?.obra_social ?? "");
    setNumeroAfiliado(fm?.numero_afiliado ?? "");
    setGrupoSanguineo(fm?.grupo_sanguineo ?? "");
    setAlergias(fm?.alergias ?? "");
    setAfeccionesCardiacas(fm?.afecciones_cardiacas ?? "");
    setAfeccionesAsmaticas(fm?.afecciones_asmaticas ?? "");
    setRestriccionesAlimentarias(fm?.restricciones_alimentarias ?? "");
    setMenuEspecial(fm?.menu_especial ?? "");
    setTutorNombre(fm?.tutor_nombre ?? "");
    setTutorTelefono(fm?.tutor_telefono_emergencia ?? "");
  }, [recordItem]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!quickMedicalInscriptionId || !canWrite) return;
    setSaving(true);
    const medicalPayload = {
      obra_social: obraSocial || null,
      numero_afiliado: numeroAfiliado || null,
      grupo_sanguineo: (grupoSanguineo || null) as GrupoSanguineo | null,
      alergias: alergias || null,
      afecciones_cardiacas: afeccionesCardiacas || null,
      afecciones_asmaticas: afeccionesAsmaticas || null,
      restricciones_alimentarias: restriccionesAlimentarias || null,
      menu_especial: menuEspecial || null,
      tutor_nombre: tutorNombre || null,
      tutor_telefono_emergencia: tutorTelefono || null,
      dni_dorso_url: recordItem?.ficha_medica?.dni_dorso_url ?? null,
      dni_reverso_url: recordItem?.ficha_medica?.dni_reverso_url ?? null,
    };

    const queueOfflineMedical = async () => {
      if (!activeEventId) return;
      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId,
        type: "MEDICAL_UPDATE",
        payload: {
          inscription_id: quickMedicalInscriptionId,
          data: medicalPayload,
        },
        label: `Ficha médica: ${recordItem?.nombre_completo ?? `#${quickMedicalInscriptionId}`}`,
        queued_at: new Date().toISOString(),
      });
      const key = cacheKeys.medical(activeEventId);
      const snap = await offlineDb.medicalRecords.get(key);
      if (snap) {
        const nextItems = snap.data.items.map((item) =>
          item.inscripcion_id === quickMedicalInscriptionId
            ? {
                ...item,
                ficha_medica: {
                  ...(item.ficha_medica ?? {
                    id: -Date.now(),
                    persona_id: item.persona_id,
                  }),
                  ...medicalPayload,
                },
              }
            : item
        );
        const nextData = { ...snap.data, items: nextItems };
        await offlineDb.medicalRecords.put({
          ...snap,
          updated_at: new Date().toISOString(),
          data: nextData,
        });
        queryClient.setQueryData(["medical-records", activeEventId], nextData);
      }
      setPendingMutationsCount(await getTotalPendingMutationsCount());
      showSnackbar({
        message:
          "Ficha médica guardada sin conexión (se sincronizará al volver la señal).",
        tone: "warning",
      });
      openQuickMedical(null);
    };

    try {
      if (!isOnline) {
        await queueOfflineMedical();
        return;
      }
      await saacApi.updateMedicalRecord(
        quickMedicalInscriptionId,
        medicalPayload
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["medical-records"] }),
        queryClient.invalidateQueries({ queryKey: ["kitchen-summary"] }),
      ]);
      showSnackbar({
        message: "Ficha médica actualizada correctamente.",
        tone: "success",
      });
      openQuickMedical(null);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineMedical();
        return;
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar la ficha médica.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={quickMedicalInscriptionId !== null}
      onClose={() => openQuickMedical(null)}
      title={recordItem?.nombre_completo ?? "Ficha Médica"}
      subtitle={
        recordItem
          ? `DNI ${recordItem.dni} · ${recordItem.edad} años · ${recordItem.rol_evento}`
          : "Información de salud y alertas médicas"
      }
      maxWidthClass="md:max-w-2xl"
    >
      {!canRead ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          Tu rol actual no tiene permisos para consultar datos sensibles de salud.
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Obra Social / Prepaga
              </label>
              <input
                disabled={!canWrite}
                value={obraSocial}
                onChange={(e) => setObraSocial(e.target.value)}
                className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                N° Afiliado
              </label>
              <input
                disabled={!canWrite}
                value={numeroAfiliado}
                onChange={(e) => setNumeroAfiliado(e.target.value)}
                className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Grupo Sanguíneo
              </label>
              <select
                disabled={!canWrite}
                value={grupoSanguineo}
                onChange={(e) => setGrupoSanguineo(e.target.value)}
                className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              >
                <option value="">Sin especificar</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-red-700 dark:text-red-300">
                Menú Especial (Cocina)
              </label>
              <input
                disabled={!canWrite}
                value={menuEspecial}
                onChange={(e) => setMenuEspecial(e.target.value)}
                placeholder="Ej. Sin TACC, Vegetariano"
                className="h-9 w-full rounded-xl border border-red-200 bg-surface-light px-3 text-sm disabled:opacity-75 dark:border-red-900/60 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-orange-700 dark:text-orange-300">
                Restricciones Alimentarias
              </label>
              <input
                disabled={!canWrite}
                value={restriccionesAlimentarias}
                onChange={(e) => setRestriccionesAlimentarias(e.target.value)}
                placeholder="Ej. Celiaquía, alergia a mayonesa/pollo"
                className="h-9 w-full rounded-xl border border-orange-200 bg-surface-light px-3 text-sm disabled:opacity-75 dark:border-orange-900/60 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Alergias
              </label>
              <textarea
                rows={2}
                disabled={!canWrite}
                value={alergias}
                onChange={(e) => setAlergias(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-surface-light p-2.5 text-xs disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Afecciones Cardíacas
              </label>
              <textarea
                rows={2}
                disabled={!canWrite}
                value={afeccionesCardiacas}
                onChange={(e) => setAfeccionesCardiacas(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-surface-light p-2.5 text-xs disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-400">
                Afecciones Asmáticas
              </label>
              <textarea
                rows={2}
                disabled={!canWrite}
                value={afeccionesAsmaticas}
                onChange={(e) => setAfeccionesAsmaticas(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-surface-light p-2.5 text-xs disabled:opacity-75 dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          {/* Emergency Tutor Contact */}
          <div className="rounded-xl border border-stone-200 bg-surface-subtle p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
              <Phone className="h-3.5 w-3.5 text-pine-600" />
              Tutor Responsable y Emergencia
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                disabled={!canWrite}
                value={tutorNombre}
                onChange={(e) => setTutorNombre(e.target.value)}
                placeholder="Nombre completo del tutor"
                className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-xs disabled:opacity-75 dark:border-stone-700 dark:bg-surface-dark"
              />
              <input
                disabled={!canWrite}
                value={tutorTelefono}
                onChange={(e) => setTutorTelefono(e.target.value)}
                placeholder="Teléfono de emergencia"
                className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-xs disabled:opacity-75 dark:border-stone-700 dark:bg-surface-dark"
              />
            </div>
          </div>

          {/* DNI Digital Documents (Supabase Storage links) */}
          {(recordItem?.ficha_medica?.dni_dorso_url ||
            recordItem?.ficha_medica?.dni_reverso_url) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-pine-200 bg-pine-50/70 p-3 text-xs dark:border-pine-900 dark:bg-pine-900/30">
              <ShieldCheck className="h-4 w-4 text-pine-600" />
              <span className="font-semibold text-pine-900 dark:text-pine-100">
                Documentación DNI (Supabase Storage):
              </span>
              {recordItem.ficha_medica.dni_dorso_url && (
                <a
                  href={recordItem.ficha_medica.dni_dorso_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-pine-700 underline dark:text-pine-300"
                >
                  Ver Frente/Dorso <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {recordItem.ficha_medica.dni_reverso_url && (
                <a
                  href={recordItem.ficha_medica.dni_reverso_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-pine-700 underline dark:text-pine-300"
                >
                  Ver Reverso <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => openQuickMedical(null)}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              Cerrar
            </button>
            {canWrite && (
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
              >
                {saving ? "Guardando..." : "Guardar Ficha Médica"}
              </button>
            )}
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
