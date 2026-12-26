import { forwardRef } from "react";
import { Button, type ButtonProps } from "./Button";
import { Icon, type IconName } from "./Icon";

export interface IconButtonProps extends Omit<ButtonProps, "children" | "leadingIcon" | "aria-label"> {
  icon: IconName;
  label: string;
  pressed?: boolean;
}
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, pressed, className = "", variant = "ghost", ...props }, ref,
) {
  return <Button {...props} ref={ref} variant={variant} aria-label={label} aria-pressed={pressed}
    className={`ui-button--icon ${className}`}><Icon name={icon} /></Button>;
});
