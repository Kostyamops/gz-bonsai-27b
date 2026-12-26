import { useLayoutEffect, useRef, type ReactNode } from "react";
import { TextArea } from "../ui";
export function Composer({ value, onChange, onSend, disabled, placeholder, actions, children }: {
  value: string; onChange: (value: string) => void; onSend: () => void | Promise<void>;
  disabled: boolean; placeholder: string; actions: ReactNode; children?: ReactNode;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const submitting = useRef(false);
  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    const resize = () => {
      element.style.height = "auto";
      element.style.height = Math.min(element.scrollHeight, 200) + "px";
    };
    resize();
    if (typeof ResizeObserver === "undefined") return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === element.clientWidth) return;
      width = element.clientWidth;
      resize();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);
  async function send() {
    if (submitting.current) return;
    submitting.current = true;
    try { await onSend(); } finally { submitting.current = false; }
  }
  return <div className="composer">
    {children}
    <TextArea ref={input} className="composer-input" value={value} onChange={(e) => onChange(e.target.value)}
      disabled={disabled} placeholder={placeholder} rows={1}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
          e.preventDefault(); void send();
        }
      }} />
    <div className="composer-actions">{actions}</div>
  </div>;
}
