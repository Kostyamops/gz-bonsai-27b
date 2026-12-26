import type { ReactNode } from "react";
import { Icon } from "./Icon";
import "./Status.css";
export function Notice({ tone = "neutral", children, action }: {
  tone?: "neutral" | "success" | "warning" | "error"; children: ReactNode; action?: ReactNode;
}) {
  return <div className={`ui-notice ui-notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
    <Icon name={tone === "error" || tone === "warning" ? "alert" : tone === "success" ? "check" : "info"} size={20} />
    <div className="ui-notice__body">{children}</div>{action && <div>{action}</div>}
  </div>;
}
