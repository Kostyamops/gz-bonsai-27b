import { useState } from "react";
import { Button, IconButton, Popover } from "../ui";
import { translate, type Locale } from "../i18n";
export function ComposerAttachments({ locale, filesDisabled, docsDisabled, onFiles, onDocs }: {
  locale: Locale; filesDisabled: boolean; docsDisabled: boolean; onFiles: () => void; onDocs: () => void;
}) {
  const [open, setOpen] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return <Popover open={open} onOpenChange={setOpen} label={t("attachFiles")}
    trigger={<IconButton icon="paperclip" label={t("attachFiles")} />}>
    <div className="composer-attachment-menu">
      <Button variant="ghost" leadingIcon="file" disabled={filesDisabled} onClick={() => { setOpen(false); onFiles(); }}>{t("attachFiles")}</Button>
      <Button variant="ghost" leadingIcon="book" disabled={docsDisabled} onClick={() => { setOpen(false); onDocs(); }}>{t("addRagDocuments")}</Button>
    </div>
  </Popover>;
}
