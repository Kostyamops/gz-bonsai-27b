import { Button, Checkbox, Select, TextField } from "./ui";
import { useState } from "react";
import type { Locale } from "./i18n";

export interface NotionBinding {
  searchTool: string;
  queryField: string;
  readTool: string | null;
  readField: string | null;
  queryDatabaseTool: string | null;
  databaseField: string | null;
  titleProperty: string;
  statusProperty: string | null;
  dueProperty: string | null;
}
export interface DiscoveredTool { name: string; inputSchema: { properties?: Record<string, unknown> } }

const labels = {
  ru: { title: "Notion", connect: "Подключить Notion", search: "Инструмент поиска", query: "Поле запроса",
    read: "Чтение страницы", readField: "Поле ID страницы", database: "Выборка базы",
    databaseField: "Поле ID базы", name: "Поле заголовка", status: "Поле статуса",
    due: "Поле срока", none: "Не выбрано", save: "Сохранить сопоставление", hint: "Выберите инструменты из полученной схемы. При отсутствии выборки доступен поиск." },
  en: { title: "Notion", connect: "Connect Notion", search: "Search tool", query: "Query field",
    read: "Page reader", readField: "Page ID field", database: "Database query",
    databaseField: "Database ID field", name: "Title property", status: "Status property",
    due: "Due property", none: "Not selected", save: "Save mapping", hint: "Select tools from the discovered schema. Search remains available without database queries." },
} as const;

export function NotionSettings({ locale, tools, initial, onConnect, onSave }: {
  locale: Locale; tools: DiscoveredTool[]; initial?: NotionBinding;
  onConnect: (url: string) => void; onSave: (binding: NotionBinding) => void;
}) {
  const t = labels[locale];
  const [binding, setBinding] = useState<NotionBinding>(initial ?? {
    searchTool: "", queryField: "", readTool: null, readField: null, queryDatabaseTool: null,
    databaseField: null, titleProperty: "Name", statusProperty: null, dueProperty: null,
  });
  const update = (patch: Partial<NotionBinding>) => setBinding((current) => ({ ...current, ...patch }));
  const properties = (name: string | null) => Object.keys(tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {});
  function select(label: string, value: string | null, options: string[], change: (value: string) => void) {
    return <label>{label}<Select value={value ?? ""} onChange={(event) => change(event.target.value)}>
      <option value="">{t.none}</option>{options.map((option) => <option key={option}>{option}</option>)}
    </Select></label>;
  }
  return <section className="notion-settings">
    <strong>{t.title}</strong><p>{t.hint}</p>
    <Button onClick={() => onConnect("https://mcp.notion.com/mcp")}>{t.connect}</Button>
    {select(t.search, binding.searchTool, tools.map((tool) => tool.name), (searchTool) => update({ searchTool, queryField: "" }))}
    {select(t.query, binding.queryField, properties(binding.searchTool), (queryField) => update({ queryField }))}
    {select(t.read, binding.readTool, tools.map((tool) => tool.name), (readTool) => update({ readTool: readTool || null, readField: null }))}
    {select(t.readField, binding.readField, properties(binding.readTool), (readField) => update({ readField: readField || null }))}
    {select(t.database, binding.queryDatabaseTool, tools.map((tool) => tool.name), (queryDatabaseTool) => update({ queryDatabaseTool: queryDatabaseTool || null, databaseField: null }))}
    {select(t.databaseField, binding.databaseField, properties(binding.queryDatabaseTool), (databaseField) => update({ databaseField: databaseField || null }))}
    {(["titleProperty", "statusProperty", "dueProperty"] as const).map((field) => <label key={field}>
      {field === "titleProperty" ? t.name : field === "statusProperty" ? t.status : t.due}
      <TextField value={binding[field] ?? ""} onChange={(event) => update({ [field]: event.target.value || null })} />
    </label>)}
    <Button disabled={!binding.searchTool || !binding.queryField || !binding.titleProperty
      || Boolean(binding.readTool && !binding.readField) || Boolean(binding.queryDatabaseTool && !binding.databaseField)}
      onClick={() => onSave(binding)}>{t.save}</Button>
  </section>;
}
