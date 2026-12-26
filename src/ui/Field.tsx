import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import "./Field.css";

type Control = ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling" }>;
export function Field({ label, hint, error, id, children }: {
  label: ReactNode; hint?: ReactNode; error?: ReactNode; id?: string; children: Control;
}) {
  const generated = useId();
  const controlId = id ?? children.props.id ?? generated;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [children.props["aria-describedby"], hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
  return <div className="ui-field">
    <label className="ui-field__label" htmlFor={controlId}>{label}</label>
    {isValidElement(children) && cloneElement(children, { id: controlId, "aria-describedby": describedBy, "aria-invalid": error ? true : children.props["aria-invalid"] })}
    {hint && <div className="ui-field__hint" id={hintId}>{hint}</div>}
    {error && <div className="ui-field__error" id={errorId}>{error}</div>}
  </div>;
}
