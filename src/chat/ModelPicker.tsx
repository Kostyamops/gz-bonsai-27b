import { useState, type ReactNode } from "react";
import { Button, Popover, Row, Status, Icon } from "../ui";
import { translate, type Locale } from "../i18n";

interface PickerModel {
  id: string; name: string; filename: string; baseModelName: string; contextSize: number; sizeBytes: number;
}
export function ModelPicker<T extends PickerModel>({ locale, name, phaseLabel, phase, models, locked, current,
  onOpen, onSelect, onStart, onStop, onCatalog, lineage, details, error, formatSize }: {
  locale: Locale; name: string; phaseLabel: string; phase: "stopped" | "starting" | "ready" | "stopping" | "error";
  models: T[]; locked: boolean; current?: string | null; onOpen: () => void; onSelect: (model: T) => void;
  onStart?: () => void; onStop: () => void; onCatalog: () => void; lineage: (model: T) => ReactNode;
  details: ReactNode; error?: string; formatSize: (bytes: number) => string;
}) {
  const [open, setOpen] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const tone = phase === "ready" ? "success" : phase === "starting" || phase === "stopping" ? "pending" : phase === "error" ? "error" : "neutral";
  function close(action: () => void) { setOpen(false); action(); }
  return <Popover open={open} onOpenChange={(value) => { setOpen(value); if (value) onOpen(); }} label={t("localModel")}
    trigger={<Button variant="ghost" className="model-picker" title={name + " · " + phaseLabel}>
      <Status tone={tone} label={<span>{phaseLabel}</span>} /><span className="model-picker__name">{name}</span>
      <Icon name="chevronDown" size={16} /></Button>}>
    <div className="chat-model-panel">
      <header><strong>{t("installedModels")}</strong><Status tone={tone} label={phaseLabel} /></header>
      {models.length ? models.map(model => <Row key={model.id} title={model.name}
        detail={`${model.baseModelName} · ${formatSize(model.sizeBytes)} · ${model.contextSize / 1024}K`}
        meta={lineage(model)} actions={<>
          {phase === "ready" && current === model.filename ? <Status tone="success" label={t("running")} /> :
            <Button aria-label={`${t("start")}: ${model.name}`} disabled={locked} onClick={() => close(() => onSelect(model))}>{t("start")}</Button>}
        </>} />) : <p>{t("noInstalledModels")}</p>}
      {error && <p className="chat-model-error" role="alert">{error}</p>}
      <div className="chat-model-details">{details}</div>
      <div className="chat-model-actions">
        {phase === "ready" && <Button disabled={locked} onClick={() => close(onStop)}>{t("stopModel")}</Button>}
        {onStart && phase !== "ready" && <Button disabled={locked} onClick={() => close(onStart)}>{t("start")}</Button>}
        <Button leadingIcon="models" onClick={() => close(onCatalog)}>{t("manageModels")}</Button>
      </div>
    </div>
  </Popover>;
}
