import { create } from "zustand";

export type SnackbarTone = "info" | "success" | "warning" | "error";

export interface SnackbarMessage {
  id: string;
  message: string;
  tone: SnackbarTone;
  durationMs: number;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

interface SnackbarState {
  current: SnackbarMessage | null;
  show: (params: {
    message: string;
    tone?: SnackbarTone;
    durationMs?: number;
    undoLabel?: string;
    onUndo?: () => void | Promise<void>;
  }) => void;
  dismiss: () => void;
}

/**
 * System Snacking store: 5-second countdown with optional "Deshacer" (Undo) action.
 */
export const useSnackbarStore = create<SnackbarState>((set) => ({
  current: null,
  show: ({
    message,
    tone = "info",
    durationMs = 5000,
    undoLabel = "Deshacer",
    onUndo,
  }) =>
    set({
      current: {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        message,
        tone,
        durationMs,
        undoLabel,
        onUndo,
      },
    }),
  dismiss: () => set({ current: null }),
}));
