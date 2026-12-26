import { BrandMark } from "../brand/BrandMark";
import { Button, Progress, Notice } from "../ui";
import { translate, type Locale } from "../i18n";

export type EmptyChatState = "loading" | "ready" | "starting" | "stopping" | "downloading" | "install" | "select" | "start" | "runtime" | "error" | "unavailable";
export function ChatEmpty({ locale, state, model, size, error, progress, onPrimary, onCatalog }: {
  locale: Locale; state: EmptyChatState; model?: string; size?: string; error?: string; progress?: number;
  onPrimary?: () => void; onCatalog: () => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const title = state === "ready" ? t("chatWelcome") : state === "loading" ? t("loadingCatalog")
    : state === "starting" ? t("starting") : state === "stopping" ? t("stopping")
    : state === "downloading" ? t("downloading") : state === "install" ? t("chooseModelFirst")
    : state === "error" ? t("modelStartFailed") : state === "unavailable" ? t("noInstalledModels")
    : state === "runtime" ? t("runtimeRequired") : t("startModelFirst");
  const action = state === "install" ? t("install") : state === "select" ? t("useModel") : state === "start" || state === "error" ? t("start") : undefined;
  return <section className="chat-empty">
    <BrandMark width={62} height={56} />
    <h1>{title}</h1>
    {state !== "ready" && model && <p>{model}{size ? ` · ${size}` : ""}</p>}
    {error && <Notice tone="error">{error}</Notice>}
    {state === "downloading" && <Progress value={progress} label={t("downloading")} />}
    {(action && onPrimary || !["ready", "loading", "starting", "stopping"].includes(state)) && <div className="chat-empty-actions">
      {action && onPrimary && <Button variant="primary" onClick={onPrimary}>{action}</Button>}
      {!["start", "select", "error"].includes(state) && <Button onClick={onCatalog}>{t("openModels")}</Button>}
    </div>}
  </section>;
}
