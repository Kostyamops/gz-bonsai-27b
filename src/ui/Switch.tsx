import { forwardRef } from "react";
import { Checkbox, type CheckboxProps } from "./Checkbox";

export const Switch = forwardRef<HTMLInputElement, CheckboxProps>(function Switch({ className = "", ...props }, ref) {
  return <Checkbox {...props} ref={ref} role="switch" className={`ui-switch ${className}`.trim()} />;
});
