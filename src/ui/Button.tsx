import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon";
import "./Button.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  busy?: boolean;
  leadingIcon?: IconName;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", busy = false, leadingIcon, disabled, type = "button", className = "", children, ...props }, ref,
) {
  return <button {...props} ref={ref} type={type} disabled={disabled || busy} aria-busy={busy || undefined}
    className={`ui-button ui-button--${variant} ${className}`.trim()}>
    <span className="ui-button__content">
      {leadingIcon && <Icon name={leadingIcon} size={16} />}{children}
    </span>
    {busy && <span className="ui-button__spinner" aria-hidden="true" />}
  </button>;
});
