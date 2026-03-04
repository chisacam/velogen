import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { ToastKind, ToastMessage, WorkspacePanel } from "../types";

interface UiState {
  activePanel: WorkspacePanel;
  toasts: ToastMessage[];
  status: string;
}

interface UiActions {
  setActivePanel: (panel: WorkspacePanel) => void;
  setPanel: (panel: WorkspacePanel) => void;
  setStatus: (status: string) => void;
  pushToast: (
    message: string,
    kind?: ToastKind,
    action?: { label: string; onClick: () => void }
  ) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiState & UiActions>()(
  devtools(
    (set) => ({
      activePanel: "session",
      toasts: [],
      status: "Ready",
      setActivePanel: (panel) => set({ activePanel: panel }),
      setPanel: (panel) => set({ activePanel: panel }),
      setStatus: (status) => set({ status }),
      pushToast: (message, kind = "info", action) => {
        const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        set((state) => ({ toasts: [...state.toasts, { id, message, kind, action }] }));
        setTimeout(() => {
          set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
        }, 3200);
      },
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
    }),
    { name: "velogen/ui" }
  )
);
