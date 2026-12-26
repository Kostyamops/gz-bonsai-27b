import { Button, Checkbox, Select, TextField } from "./ui";
import { useState } from "react";
import type { Locale } from "./i18n";
import type { DiscoveredTool } from "./NotionSettings";

export interface CalendarBinding {
  calendarsTool: string; eventsTool: string; calendarField: string; startField: string; endField: string;
  zoneField: string | null; cursorField: string | null; expandField: string | null;
  timeZone: string; calendarIds: string[];
}
export const calendarMcpUrl = "https://calendarmcp.googleapis.com/mcp/v1";
const labels = {
  ru: { title: "Google Calendar", connect: "Подключить Calendar", calendarsTool: "Список календарей", eventsTool: "Список событий",
    calendarField: "Поле календаря", startField: "Поле начала", endField: "Поле конца", zoneField: "Поле часового пояса",
    cursorField: "Поле следующей страницы", expandField: "Поле повторений", zone: "Часовой пояс IANA",
    ids: "Календари", save: "Сохранить сопоставление", none: "Не выбрано", hint: "Выберите инструменты и календари из подключённого профиля." },
  en: { title: "Google Calendar", connect: "Connect Calendar", calendarsTool: "List calendars", eventsTool: "List events",
    calendarField: "Calendar field", startField: "Start field", endField: "End field", zoneField: "Time zone field",
    cursorField: "Page token field", expandField: "Recurrence field", zone: "IANA time zone",
    ids: "Calendars", save: "Save mapping", none: "Not selected", hint: "Select tools and calendars from the connected profile." },
} as const;

export function CalendarSettings({ locale, tools, calendars, initial, onConnect, onSave, onLoadCalendars }: {
  locale: Locale; tools: DiscoveredTool[]; calendars: { id: string; title: string }[]; initial?: CalendarBinding;
  onConnect: (url: string) => void; onSave: (binding: CalendarBinding) => void; onLoadCalendars?: (tool: string) => void;
}) {
  const t = labels[locale];
  const [binding, setBinding] = useState<CalendarBinding>(initial ?? {
    calendarsTool: "", eventsTool: "", calendarField: "", startField: "", endField: "",
    zoneField: null, cursorField: null, expandField: null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, calendarIds: [],
  });
  const update = (patch: Partial<CalendarBinding>) => setBinding((current) => ({ ...current, ...patch }));
  const properties = (name: string) => Object.keys(tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {});
  function select(label: string, value: string | null, options: string[], change: (value: string) => void) {
    return <label>{label}<Select value={value ?? ""} onChange={(event) => change(event.target.value)}>
      <option value="">{t.none}</option>{options.map((option) => <option key={option}>{option}</option>)}
    </Select></label>;
  }
  let zoneValid = true;
  try { new Intl.DateTimeFormat("en", { timeZone: binding.timeZone }); } catch { zoneValid = false; }
  return <section className="calendar-settings">
    <strong>{t.title}</strong><p>{t.hint}</p><Button onClick={() => onConnect(calendarMcpUrl)}>{t.connect}</Button>
    {select(t.calendarsTool, binding.calendarsTool, tools.map((tool) => tool.name), (calendarsTool) => update({ calendarsTool }))}
    {onLoadCalendars && <Button disabled={!binding.calendarsTool} onClick={() => onLoadCalendars(binding.calendarsTool)}>{t.ids} ↻</Button>}
    {select(t.eventsTool, binding.eventsTool, tools.map((tool) => tool.name), (eventsTool) => update({ eventsTool, calendarField: "", startField: "", endField: "", zoneField: null, cursorField: null, expandField: null }))}
    {(["calendarField", "startField", "endField", "zoneField", "cursorField", "expandField"] as const).map((field) =>
      <div key={field}>{select(t[field], binding[field], properties(binding.eventsTool), (value) => update({ [field]: value || null }))}</div>)}
    <label>{t.zone}<TextField value={binding.timeZone} onChange={(event) => update({ timeZone: event.target.value })} /></label>
    <fieldset><legend>{t.ids}</legend>{calendars.map((calendar) => <label key={calendar.id}>
      <Checkbox checked={binding.calendarIds.includes(calendar.id)} onChange={(event) => update({
        calendarIds: event.target.checked ? [...binding.calendarIds, calendar.id] : binding.calendarIds.filter((id) => id !== calendar.id),
      })} />{calendar.title}
    </label>)}</fieldset>
    <Button disabled={!binding.calendarsTool || !binding.eventsTool || !binding.calendarField || !binding.startField
      || !binding.endField || new Set([binding.calendarField, binding.startField, binding.endField]).size !== 3
      || !zoneValid || !binding.calendarIds.length} onClick={() => onSave(binding)}>{t.save}</Button>
  </section>;
}
