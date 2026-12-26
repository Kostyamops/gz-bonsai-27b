import { cloneElement, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, type ButtonProps } from "./Button";
import { useLayer, usePosition } from "./overlay";
import "./Popover.css";

export function Menu({ trigger, open, onOpenChange, children, label }: {
  trigger: ReactElement<{ onClick?: (event: MouseEvent) => void; "aria-expanded"?: boolean; "aria-haspopup"?: "menu" }>;
  open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode; label: string;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const position = usePosition(open, anchor, panel);
  useLayer(open, () => onOpenChange(false), (node) => !!(anchor.current?.contains(node) || panel.current?.contains(node)),
    () => anchor.current?.querySelector<HTMLElement>("button, [tabindex], a")?.focus());
  useLayoutEffect(() => {
    if (open && position.visibility === "visible") panel.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open, position.visibility]);
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: number;
    if (event.key === "ArrowDown") next = (index + 1) % items.length;
    else if (event.key === "ArrowUp") next = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Tab") { onOpenChange(false); return; }
    else return;
    event.preventDefault(); items[next]?.focus();
  }
  return <><span ref={anchor} className="ui-overlay-anchor">{cloneElement(trigger, {
    "aria-expanded": open, "aria-haspopup": "menu",
    onClick: (event: MouseEvent) => { trigger.props.onClick?.(event); if (!event.defaultPrevented) onOpenChange(!open); },
  })}</span>
    {open && createPortal(<div ref={panel} className="ui-menu" role="menu" aria-label={label} style={position} onKeyDown={navigate}>{children}</div>, (anchor.current?.closest("dialog") ?? document.body))}
  </>;
}
export function MenuItem({ className = "", ...props }: ButtonProps) {
  return <Button {...props} variant="ghost" role="menuitem" className={`ui-menu-item ${className}`} />;
}
