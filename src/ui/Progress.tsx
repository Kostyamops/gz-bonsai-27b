import "./Status.css";
export function Progress({ value, label }: { value?: number; label: string }) {
  const bounded = value === undefined ? undefined : Math.max(0, Math.min(100, value));
  return <div className={`ui-progress${bounded === undefined ? " ui-progress--indeterminate" : ""}`}
    role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={bounded}>
    <span style={bounded === undefined ? undefined : { width: `${bounded}%` }} />
  </div>;
}
