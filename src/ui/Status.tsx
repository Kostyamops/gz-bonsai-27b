import type { ReactNode } from "react";
import "./Status.css";
export type StatusTone = "neutral" | "success" | "pending" | "error";
export function Status({ tone = "neutral", label }: { tone?: StatusTone; label: ReactNode }) {
  return <span className={`ui-status ui-status--${tone}`}><i aria-hidden="true" />{label}</span>;
}
