import type { ReactNode } from "react";
import { Row, Status, Progress } from "../ui";

export function ModelRow({ title, detail, status, progress, actions, selected }: {
  title: ReactNode; detail: ReactNode; status?: string;
  progress?: { label: string; value?: number }; actions: ReactNode; selected?: boolean;
}) {
  return <article className={`model-row${selected ? " model-row--selected" : ""}`}>
    <Row title={title} detail={detail} meta={status ? <Status tone={selected ? "success" : "neutral"} label={status} /> : undefined} />
    {progress && <div className="model-row-progress" role="status"><span>{progress.label}</span><Progress label={progress.label} value={progress.value} /></div>}
    <div className="model-row-actions">{actions}</div>
  </article>;
}
