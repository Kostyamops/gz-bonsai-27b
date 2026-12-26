import { useId, type ReactNode } from "react";
import "./Section.css";
export function Section({ title, description, actions, children }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode;
}) {
  const id = useId();
  return <section className="ui-section" aria-labelledby={id}>
    <header className="ui-section-header"><div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>
      {actions && <div className="ui-section-actions">{actions}</div>}</header>{children}
  </section>;
}
