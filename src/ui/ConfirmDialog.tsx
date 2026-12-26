import { useRef, type ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import "./Popover.css";

export function ConfirmDialog({ title, open, onOpenChange, confirmLabel, cancelLabel, onConfirm, busy = false, danger = false, children }: {
  title: ReactNode; open: boolean; onOpenChange: (open: boolean) => void;
  confirmLabel: string; cancelLabel: string; onConfirm: () => void | Promise<void>;
  busy?: boolean; danger?: boolean; children?: ReactNode;
}) {
  const submitting = useRef(false);
  return <Dialog title={title} alert open={open} onOpenChange={(value) => { if (!busy && !submitting.current) onOpenChange(value); }}>
    {children}
    <div className="ui-dialog__actions">
      <Button autoFocus disabled={busy} onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
      <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={async () => {
        if (busy || submitting.current) return;
        submitting.current = true;
        try { await onConfirm(); } finally { submitting.current = false; }
      }}>{confirmLabel}</Button>
    </div>
  </Dialog>;
}
