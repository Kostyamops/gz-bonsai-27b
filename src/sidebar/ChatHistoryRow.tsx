import { useState } from "react";
import { IconButton, Menu, MenuItem, Button } from "../ui";
import { translate, type Locale } from "../i18n";
import type { ChatSession } from "../chatStore";

export function ChatHistoryRow({ chat, active, locale, folders, canDelete, onSelect, onRename, onDelete, onMove }: {
  chat: ChatSession; active: boolean; locale: Locale; folders: { id: string; name: string }[];
  canDelete: boolean; onSelect: () => void; onRename: () => void; onDelete: () => void; onMove: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const run = (action: () => void) => { setOpen(false); action(); };
  return <div className={`chat-history-row${active ? " chat-history-row--active" : ""}`}>
    <Button className="chat-history-link" variant="ghost" title={chat.title} aria-current={active ? "page" : undefined} onClick={onSelect}>{chat.title}</Button>
    <Menu open={open} onOpenChange={setOpen} label={chat.title}
      trigger={<IconButton icon="more" label={`${t("historyActions")}: ${chat.title}`} />}>
      <MenuItem onClick={() => run(onRename)}>{t("renameChat")}</MenuItem>
      {folders.length > 0 && <MenuItem disabled={chat.folderId == null} onClick={() => run(() => onMove(null))}>{t("moveChat")} · {t("noFolder")}</MenuItem>}
      {folders.filter(f => f.id !== chat.folderId).map(f => <MenuItem key={f.id} onClick={() => run(() => onMove(f.id))}>{t("moveChat")} · {f.name}</MenuItem>)}
      <MenuItem disabled={!canDelete} onClick={() => run(onDelete)}>{t("deleteChat")}</MenuItem>
    </Menu>
  </div>;
}

export function historyDay(timestamp: number, now = new Date()): "historyToday" | "historyYesterday" | "historyEarlier" {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  return timestamp >= today.getTime() ? "historyToday" : timestamp >= yesterday.getTime() ? "historyYesterday" : "historyEarlier";
}
