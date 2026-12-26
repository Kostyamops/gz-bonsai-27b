import { forwardRef, type SelectHTMLAttributes } from "react";
import "./Field.css";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className = "", ...props }, ref,
) {
  return <select {...props} ref={ref} className={`ui-input ui-select ${className}`.trim()} />;
});
