import type { ReactNode } from "react";
export function ChatHeader({ title, children }: { title: string; children: ReactNode }) {
  return <header className="pane-bar"><h2 className="chat-header-title" title={title}>{title}</h2>
    <div className="chat-header-actions">{children}</div></header>;
}
