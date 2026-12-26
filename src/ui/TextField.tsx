import { forwardRef, type InputHTMLAttributes } from "react";
import "./Field.css";

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextField(
  { className = "", type = "text", ...props }, ref,
) {
  return <input {...props} type={type} ref={ref} className={`ui-input ${className}`.trim()} />;
});
