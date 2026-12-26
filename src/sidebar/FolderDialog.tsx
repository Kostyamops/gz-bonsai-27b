import { useEffect, useRef, useState } from "react";
import { translate, type Locale } from "../i18n";
import { Button, Dialog, Field, TextField } from "../ui";
import { normalizeChatTitle } from "../chatStore";

export function FolderDialog({ locale, initialName, onSave, onClose }: {
  locale: Locale; initialName?: string; onSave: (name: string) => void; onClose: () => void;
}) {
  const [value, setValue] = useState(initialName ?? "");
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const name = normalizeChatTitle(value);
  const editing = initialName !== undefined;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    if (editing) input.current?.select();
  }, [editing]);
  return <Dialog open title={t(editing ? "renameFolder" : "newFolder")} onOpenChange={open => { if (!open) onClose(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (name) onSave(name);
    }}>
      <Field label={t("folderName")}>
        <TextField ref={input} value={value} maxLength={80} onChange={event => setValue(event.target.value)} />
      </Field>
      <div className="ui-dialog__actions">
        <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" variant="primary" disabled={!name}>{t(editing ? "save" : "createFolder")}</Button>
      </div>
    </form>
  </Dialog>;
}
