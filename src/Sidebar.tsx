import type { ReactNode } from "react";

export function Sidebar({ collapsed, header, newChat, history, footer }: {
  collapsed: boolean;
  header: ReactNode;
  newChat: ReactNode;
  history: ReactNode;
  footer: ReactNode;
}) {
  return <aside id="app-sidebar" className="sidebar" aria-hidden={collapsed} inert={collapsed}>
    {header}
    <nav className="sidebar-new-chat">{newChat}</nav>
    {history}
    <div className="sidebar-footer">{footer}</div>
  </aside>;
}
