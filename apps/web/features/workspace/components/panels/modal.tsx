'use client';

import { useEffect } from "react";
import { useUiStore } from "../../stores/ui.store";
import styles from "./modal.module.css";

export function Modal() {
  const dialog = useUiStore((state) => state.confirmationDialog);
  const dismissConfirmationDialog = useUiStore((state) => state.dismissConfirmationDialog);

  useEffect(() => {
    if (dialog) {
      const handleEscape = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          dialog.onCancel?.();
          dismissConfirmationDialog();
        }
      };

      window.addEventListener("keydown", handleEscape);
      return () => window.removeEventListener("keydown", handleEscape);
    }
  }, [dialog, dismissConfirmationDialog]);

  if (!dialog) {
    return null;
  }

  return (
    <div className={styles.overlay} onClick={dismissConfirmationDialog}>
      <div
        className={styles.content}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{dialog.title}</h2>
        <p>{dialog.message}</p>
        <div className={styles.actions}>
          <button className={styles.cancel} onClick={dismissConfirmationDialog}>
            {dialog.cancelLabel}
          </button>
          <button
            className={styles.confirm}
            onClick={() => {
              dialog.onConfirm();
              dismissConfirmationDialog();
            }}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
