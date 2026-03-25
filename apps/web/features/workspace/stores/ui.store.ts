import { create } from "zustand";
import { devtools } from "zustand/middleware";

import type { ToastKind, ToastMessage, WorkspacePanel } from "../types";

interface ErrorContext {
  endpoint?: string;
  httpStatus?: number;
  suggestion?: string;
}

interface UiState {
  activePanel: WorkspacePanel;
  toasts: ToastMessage[];
  status: string;
  confirmationDialog?: {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm: () => void;
    onCancel?: () => void;
  };
}

export interface ToastOptions {
  duration?: number;
}

interface UiActions {
  setActivePanel: (panel: WorkspacePanel) => void;
  setPanel: (panel: WorkspacePanel) => void;
  setStatus: (status: string) => void;
  pushToast: (
    message: string,
    kind?: ToastKind,
    action?: { label: string; onClick: () => void },
    options?: ToastOptions
  ) => void;
  pushErrorToast: (error: Error | string, context?: ErrorContext) => void;
  dismissToast: (id: string) => void;
  showConfirmationDialog: (dialog: {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm: () => void;
    onCancel?: () => void;
  }) => void;
  dismissConfirmationDialog: () => void;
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
      pushToast: (message, kind = "info", action, options) => {
        const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const duration = options?.duration ?? 4000;
        set((state) => ({ toasts: [...state.toasts, { id, message, kind, action }] }));
        setTimeout(() => {
          set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
        }, duration);
      },
      pushErrorToast: (error, context) => {
        const errorMessage = error instanceof Error ? error.message : String(error);
        let actionableMessage = errorMessage;

        if (context?.httpStatus === 400) {
          actionableMessage = `${errorMessage}\n\nCheck your input and try again.`;
        } else if (context?.httpStatus === 401 || context?.httpStatus === 403) {
          actionableMessage = `${errorMessage}\n\nPlease verify your authentication credentials.`;
        } else if (context?.httpStatus === 404) {
          actionableMessage = `${errorMessage}\n\nPlease refresh the page or try again.`;
        } else if (context?.httpStatus === 429) {
          actionableMessage = `${errorMessage}\n\nToo many requests. Please wait a moment before trying again.`;
        } else if (context?.httpStatus === 500) {
          actionableMessage = `${errorMessage}\n\nA server error occurred. Please try again later.`;
        } else if (context?.httpStatus === 503) {
          actionableMessage = `${errorMessage}\n\nService temporarily unavailable. Please try again later.`;
        } else if (context?.suggestion) {
          actionableMessage = `${errorMessage}\n\n${context.suggestion}`;
        }

        const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        set((state) => ({ toasts: [...state.toasts, { id, message: actionableMessage, kind: "error" }] }));
        setTimeout(() => {
          set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
        }, 6000);
      },
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
    }),
    { name: "velogen/ui" }
  )
);
