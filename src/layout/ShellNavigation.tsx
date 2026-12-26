import { Button, type IconName } from "../ui";
export function ShellNavigation({ current, onNavigate, labels }: {
  current: string; onNavigate: (page: "chat" | "models" | "integrations") => void;
  labels: { chat: string; models: string; integrations: string };
}) {
  const items = [["chat", "chat"], ["models", "models"], ["integrations", "tools"]] as const satisfies readonly (readonly [string, IconName])[];
  return <nav className="shell-navigation" aria-label={labels.chat}>
    {items.filter(([page]) => page !== "chat" || current !== "chat").map(([page, icon]) => <Button key={page} variant="ghost" leadingIcon={icon}
      aria-current={current === page ? "page" : undefined} onClick={() => onNavigate(page)}>{labels[page]}</Button>)}
  </nav>;
}
