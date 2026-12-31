import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export function ErrorNotice({ title, message }: { title: string; message: string }) {
  return (
    <div className="analyzer-error" role="alert">
      <span className="error-icon">!</span>
      <div><strong>{title}</strong><p>{message}</p></div>
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <div className="plan-empty-state">
      <span className="empty-plan-icon"><Icon name={icon} size={22} /></span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

/** Deletes on the second click, so a single slip never loses data. */
export function DeleteButton({ label, onDelete }: { label: string; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4_000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <button
      className={`small-button${armed ? " small-button--danger" : ""}`}
      type="button"
      aria-label={armed ? `Confirm: delete ${label}` : `Delete ${label}`}
      onClick={() => (armed ? onDelete() : setArmed(true))}
    >
      <Icon name="trash" size={13} /> {armed ? "Confirm" : "Delete"}
    </button>
  );
}
