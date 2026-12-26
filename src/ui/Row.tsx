import type { ReactNode } from "react";
import "./Section.css";
export function Row({ leading, title, detail, meta, actions, selected = false }: {
  leading?: ReactNode; title: ReactNode; detail?: ReactNode; meta?: ReactNode; actions?: ReactNode; selected?: boolean;
}) {
  return <div className={`ui-row${selected ? " ui-row--selected" : ""}`}>
    {leading && <div className="ui-row__leading">{leading}</div>}
    <div className="ui-row__body"><div className="ui-row__title">{title}</div>
      {detail && <div className="ui-row__detail">{detail}</div>}{meta && <div className="ui-row__meta">{meta}</div>}</div>
    {actions && <div className="ui-section-actions">{actions}</div>}
  </div>;
}
