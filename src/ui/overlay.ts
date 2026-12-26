import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const layers: symbol[] = [];
export function useLayer(open: boolean, onClose: () => void, contains: (target: Node) => boolean, restore?: () => void) {
  const closeRef = useRef(onClose);
  const containsRef = useRef(contains);
  const restoreRef = useRef(restore);
  closeRef.current = onClose;
  containsRef.current = contains;
  restoreRef.current = restore;
  useEffect(() => {
    if (!open) return;
    const token = Symbol();
    layers.push(token);
    const top = () => layers[layers.length - 1] === token;
    const key = (event: KeyboardEvent) => {
      if (top() && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
    };
    const pointer = (event: PointerEvent) => {
      if (top() && event.target instanceof Node && !containsRef.current(event.target)) closeRef.current();
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", pointer, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", pointer, true);
      const index = layers.indexOf(token);
      if (index >= 0) layers.splice(index, 1);
      restoreRef.current?.();
    };
  }, [open]);
}

export function usePosition(open: boolean, anchor: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
  const [position, setPosition] = useState({ top: 0, left: 0, visibility: "hidden" as "hidden" | "visible" });
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      if (!anchor.current || !panel.current) return;
      const a = anchor.current.getBoundingClientRect();
      const p = panel.current.getBoundingClientRect();
      const margin = 8;
      const below = a.bottom + 4;
      const top = below + p.height <= window.innerHeight - margin ? below : Math.max(margin, a.top - p.height - 4);
      setPosition({ top, left: Math.max(margin, Math.min(a.left, window.innerWidth - p.width - margin)), visibility: "visible" });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (panel.current) observer?.observe(panel.current);
    return () => { window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); observer?.disconnect(); };
  }, [open, anchor, panel]);
  return position;
}
