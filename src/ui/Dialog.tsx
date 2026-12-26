import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLayer } from "./overlay";
import "./Popover.css";

export function Dialog({ title, open, onOpenChange, children, alert = false }: {
  title: ReactNode; alert?: boolean; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const dialog = ref.current;
    previous.current = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      if (dialog.open) {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      }
      if (previous.current?.isConnected) previous.current.focus();
    };
  }, [open]);
  useLayer(open, () => onOpenChange(false), (node) => !!ref.current?.contains(node));
  if (!open) return null;
  return createPortal(<dialog ref={ref} className="ui-dialog" role={alert ? "alertdialog" : undefined} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); onOpenChange(false); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onOpenChange(false);
    }}>
    <h2 id={id}>{title}</h2>{children}
  </dialog>, document.body);
}
