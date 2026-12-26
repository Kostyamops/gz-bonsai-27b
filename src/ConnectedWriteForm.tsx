import { invoke } from "@tauri-apps/api/core";
import { WriteDraftForm, type WriteRequest } from "./WriteDraftForm";
import type { Locale } from "./i18n";
export function ConnectedWriteForm({ locale, initial, destination }: { locale: Locale; initial: WriteRequest; destination: string }) {
  return <WriteDraftForm locale={locale} initial={initial} destination={destination}
    prepare={(request) => invoke<string>("write_prepare", { request })}
    cancel={(token) => invoke("write_cancel", { token })}
    execute={(token, request) => invoke("write_execute", { token, request })} />;
}
export function emptyWrite(profileId: string, operation: "create_event" | "create_task"): WriteRequest {
  return { profileId, draft: operation === "create_event"
    ? { operation, title: "", start: "", end: "", time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, calendar_id: "" }
    : { operation, title: "", database_id: "", due: null } };
}
