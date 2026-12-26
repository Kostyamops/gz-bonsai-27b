import { cloneElement, useRef, type ReactElement, type ReactNode, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useLayer, usePosition } from "./overlay";
import "./Popover.css";

export interface PopoverProps {
  trigger: ReactElement<{ onClick?: (event: MouseEvent) => void; "aria-expanded"?: boolean }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  label?: string;
}
export function Popover({ trigger, open, onOpenChange, children, label }: PopoverProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const position = usePosition(open, anchor, panel);
  useLayer(open, () => onOpenChange(false), (node) => !!(anchor.current?.contains(node) || panel.current?.contains(node)),
    () => anchor.current?.querySelector<HTMLElement>("button, [tabindex], a, input")?.focus());
  return <>
    <span ref={anchor} className="ui-overlay-anchor">{cloneElement(trigger, {
      "aria-expanded": open,
      onClick: (event: MouseEvent) => { trigger.props.onClick?.(event); if (!event.defaultPrevented) onOpenChange(!open); },
    })}</span>
    {open && createPortal(<div ref={panel} className="ui-popover" role="dialog" aria-label={label} style={position}>{children}</div>, (anchor.current?.closest("dialog") ?? document.body))}
  </>;
}
