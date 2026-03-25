'use client';

import { useCallback } from "react";
import { useUiStore } from "../../stores/ui.store";
import { type ToastStackProps } from "./panel-types";
import commonStyles from "./common-panel.module.css";

export function ToastStack({ toasts }: ToastStackProps) {
  const dismissToast = useUiStore((state) => state.dismissToast);

  const handleDismiss = useCallback(
    (id: string) => (event: React.MouseEvent) => {
      event.stopPropagation();
      dismissToast(id);
    },
    [dismissToast]
  );

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className={commonStyles.toastStack}>
      {toasts.map((toast) => (
        <div key={toast.id} className={`${commonStyles.toastItem} ${commonStyles[toast.kind] || ''}`}>
          <span>{toast.message}</span>
          {toast.action ? (
            <button
              type="button"
              className={commonStyles.toastAction}
              onClick={toast.action.onClick}
            >
              {toast.action.label}
            </button>
          ) : null}
          <button
            type="button"
            className={commonStyles.toastDismiss}
            onClick={handleDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
