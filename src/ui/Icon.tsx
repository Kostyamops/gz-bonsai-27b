import { iconPaths, type IconName } from "./icons/paths";

export function Icon({ name, size = 20 }: { name: IconName; size?: 16 | 20 | 24 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={iconPaths[name]} />
  </svg>;
}
export type { IconName } from "./icons/paths";
