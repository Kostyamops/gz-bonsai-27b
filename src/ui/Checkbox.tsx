import { forwardRef, type InputHTMLAttributes } from "react";
import "./Field.css";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ className = "", ...props }, ref) {
  return <input {...props} type="checkbox" ref={ref} className={`ui-checkbox ${className}`.trim()} />;
});
