import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { translate, type Locale } from "./i18n";
import type { ExternalProfile } from "./externalProfiles";

interface Props {
  locale: Locale;
  profiles: ExternalProfile[];
  disabled: boolean;
  selectedPath: string;
  onProfiles: (profiles: ExternalProfile[]) => void;
  onSelect: (profile: ExternalProfile) => void;
  onRemove: (profile: ExternalProfile) => Promise<void>;
  onVerify: (profile: ExternalProfile, report: (message: string) => void) => Promise<string>;
}

export function ExternalProfilesPanel({ locale, profiles, disabled, selectedPath, onProfiles, onSelect, onRemove, onVerify }: Props) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const [preview, setPreview] = useState<ExternalProfile | null>(null);
  const [folderCandidate, setFolderCandidate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function inspect(folder?: string) {
    setFolderCandidate(folder ?? null);
    setBusy(true); setError(""); setMessage(""); setPreview(null);
    try {
      setPreview(await invoke<ExternalProfile>("inspect_external_folder", { folder: folder ?? null }));
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  async function chooseEngine(profile?: ExternalProfile) {
    try {
      const runtimePath = await open({ directory: false, multiple: false });
      if (typeof runtimePath !== "string") return;
      const folder = profile?.root ?? preview?.root ?? folderCandidate;
      setBusy(true); setError(""); setMessage(""); setPreview(null);
      setPreview(await invoke<ExternalProfile>("inspect_external_folder", { folder, runtimePath }));
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  async function choose() {
    try {
      const folder = await open({ directory: true, multiple: false });
      if (typeof folder === "string") await inspect(folder);
    } catch (reason) { setError(String(reason)); }
  }
  async function save() {
    if (!preview) return;
    setBusy(true); setError("");
    try {
      const saved = await invoke<ExternalProfile>("save_external_profile", { profile: preview });
      onProfiles([...profiles.filter((profile) => profile.id !== saved.id), saved]);
      setPreview(null); setMessage(t("externalSaved"));
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  async function verify(profile: ExternalProfile) {
    setBusy(true); setError(""); setMessage(t("externalChecking"));
    try { setMessage(await onVerify(profile, setMessage)); }
    catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  async function remove(profile: ExternalProfile) {
    setBusy(true); setError(""); setMessage("");
    try {
      await onRemove(profile);
      setMessage(t("externalRemoved"));
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  return <section className="external-profiles">
    <div className="section-heading"><div><h2>{t("externalTitle")}</h2><p>{t("externalHint")}</p></div></div>
    <div className="external-actions">
      <button className="quiet" disabled={disabled || busy} onClick={() => void inspect()}>{t("externalCheckDefault")}</button>
      <button className="quiet" disabled={disabled || busy} onClick={() => void choose()}>{t("externalChoose")}</button>
      <button className="quiet" disabled={disabled || busy} onClick={() => void chooseEngine()}>{t("externalChooseEngine")}</button>
    </div>
    {preview && <div className="external-preview">
      <strong>{t("externalReview")}</strong>
      <dl>
        <dt>{t("runtime")}</dt><dd>{preview.runtimePath}</dd>
        <dt>{t("model")}</dt><dd>{preview.modelPath}</dd>
        <dt>{t("projector")}</dt><dd>{preview.projectorPath ?? t("textOnly")}</dd>
      </dl>
      <div className="external-actions">
        <button className="primary" disabled={disabled || busy} onClick={() => void save()}>{t("externalConfirm")}</button>
        <button className="quiet" disabled={busy} onClick={() => setPreview(null)}>{t("cancel")}</button>
      </div>
    </div>}
    {profiles.map((profile) => <div className="external-preview" key={profile.id}>
      <strong>{profile.modelKind === "bonsai1" ? "Bonsai 4B · Q1_0" : "Bonsai 2 4B · PQ2_0"}</strong><p className="external-path">{profile.root}</p>
      {profile.discovered && <p>{locale === "ru" ? "Найдена автоматически. Исходные файлы используются на месте." : "Discovered automatically. Original files are used in place."}</p>}
      <div className="external-actions">
        <button className="quiet" disabled={disabled || busy || selectedPath === profile.modelPath} onClick={() => onSelect(profile)}>{selectedPath === profile.modelPath ? t("selected") : t("useModel")}</button>
        <button className="quiet" disabled={disabled || busy} onClick={() => void verify(profile)}>{t("externalVerify")}</button>
        {!profile.discovered && <button className="quiet" disabled={disabled || busy} onClick={() => void chooseEngine(profile)}>{t("externalChooseEngine")}</button>}
        {!profile.discovered && <button className="quiet danger" disabled={disabled || busy} onClick={() => void remove(profile)}>{t("externalForget")}</button>}
      </div>
    </div>)}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
