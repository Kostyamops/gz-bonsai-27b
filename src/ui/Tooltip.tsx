import { cloneElement, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePosition } from "./overlay";
import "./Popover.css";

export function Tooltip({ children, content }: {
  children: ReactElement<{ "aria-describedby"?: string }>; content: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const position = usePosition(open, anchor, panel);
  return <><span ref={anchor} className="ui-overlay-anchor" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
    onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
    {cloneElement(children, { "aria-describedby": [children.props["aria-describedby"], open ? id : undefined].filter(Boolean).join(" ") || undefined })}
  </span>{open && createPortal(<div ref={panel} id={id} role="tooltip" className="ui-tooltip" style={position}>{content}</div>, (anchor.current?.closest("dialog") ?? document.body))}</>;
}
