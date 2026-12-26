import type { ReactNode } from "react";
import "./Section.css";
export function EmptyState({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <div className="ui-empty-state"><h2>{title}</h2>{description && <p>{description}</p>}
    {actions && <div className="ui-section-actions">{actions}</div>}</div>;
}
