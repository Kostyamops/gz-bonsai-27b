import { useRef, useState } from "react";
import { translate, type Locale } from "../i18n";
import { Button, IconButton, Menu, MenuItem } from "../ui";

export function FolderRow({ name, locale, expanded, onToggle, onCreate, onRename, onDelete }: {
  name: string; locale: Locale; expanded: boolean; onToggle: () => void;
  onCreate: () => void; onRename: () => void; onDelete: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  function run(action: () => void) {
    // A dialog opened from this menu must restore focus to the persistent button.
    trigger.current?.focus();
    setOpen(false);
    action();
  }
  return <div className="folder-row">
    <Button variant="ghost" title={name} leadingIcon={expanded ? "chevronDown" : "chevronRight"}
      aria-expanded={expanded} onClick={onToggle}><span>{name}</span></Button>
    <Menu open={open} onOpenChange={setOpen} label={name}
      trigger={<IconButton ref={trigger} icon="more" label={`${t("folderActions")}: ${name}`} />}>
      <MenuItem leadingIcon="plus" onClick={() => run(onCreate)}>{t("navChat")}</MenuItem>
      <MenuItem leadingIcon="edit" onClick={() => run(onRename)}>{t("renameFolder")}</MenuItem>
      <MenuItem leadingIcon="trash" onClick={() => run(onDelete)}>{t("deleteFolder")}</MenuItem>
    </Menu>
  </div>;
}
