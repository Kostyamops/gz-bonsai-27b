import { forwardRef, type TextareaHTMLAttributes } from "react";
import "./Field.css";

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea(
  { className = "", ...props }, ref,
) {
  return <textarea {...props} ref={ref} className={`ui-input ui-textarea ${className}`.trim()} />;
});
