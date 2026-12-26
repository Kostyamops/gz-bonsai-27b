import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/ui/tokens.css";
import { Button, IconButton, Field, TextField, TextArea, Select, Checkbox, Switch, Popover, Menu, MenuItem, Tooltip, ConfirmDialog, PageHeader, Section, Row, Status, Notice, Progress, EmptyState } from "../../src/ui";
import "./stand.css";

function Stand() {
  const [theme, setTheme] = useState("green");
  const [locale, setLocale] = useState("ru");
  const [layer, setLayer] = useState("");
  const t = (ru: string, en: string) => locale === "ru" ? ru : en;
  document.documentElement.dataset.theme = theme;
  return <main className="design-stand">
    <PageHeader title={t("Стенд компонентов", "Component preview")} actions={<>
      <Select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
        <option value="white">White</option><option value="green">Green</option><option value="black">Dark</option>
      </Select>
      <Select aria-label="Language" value={locale} onChange={(e) => setLocale(e.target.value)}><option value="ru">RU</option><option value="en">EN</option></Select>
    </>} />
    <Section title={t("Действия", "Actions")}>
      <div className="stand-actions">{(["primary", "secondary", "ghost", "danger"] as const).map(v => <Button key={v} variant={v}>{v}</Button>)}
        <Button busy>{t("Загрузка", "Loading")}</Button><Button disabled>{t("Недоступно", "Disabled")}</Button>
        <Tooltip content={t("Панель", "Panel")}><IconButton icon="panel" label={t("Панель", "Panel")} /></Tooltip>
      </div>
    </Section>
    <Section title={t("Поля", "Fields")}>
      <Field label={t("Путь", "Path")} hint={t("Локальный файл", "Local file")} error={t("Проверьте путь", "Check path")}><TextField /></Field>
      <Field label={t("Текст", "Text")}><TextArea /></Field>
      <Field label={t("Выбор", "Selection")}><Select><option>One</option><option>Two</option></Select></Field>
      <Field label={t("Флажок", "Checkbox")}><Checkbox /></Field>
      <Field label={t("Переключатель", "Switch")}><Switch /></Field>
    </Section>
    <Section title={t("Слои", "Overlays")}>
      <div className="stand-actions">
        <Menu label="Menu" trigger={<Button>Menu</Button>} open={layer === "menu"} onOpenChange={v => setLayer(v ? "menu" : "")}><MenuItem>One</MenuItem><MenuItem disabled>Two</MenuItem></Menu>
        <Popover trigger={<Button>Popover</Button>} open={layer === "panel"} onOpenChange={v => setLayer(v ? "panel" : "")}><TextField aria-label="Example" /></Popover>
        <Button onClick={() => setLayer("dialog")}>Dialog</Button>
      </div>
      <ConfirmDialog title={t("Подтвердить?", "Confirm?")} open={layer === "dialog"} onOpenChange={v => !v && setLayer("")}
        cancelLabel={t("Отмена", "Cancel")} confirmLabel={t("Подтвердить", "Confirm")} onConfirm={() => setLayer("")} />
    </Section>
    <Section title={t("Состояния", "States")}>
      <Row title={t("Длинное имя модели", "Long model name")} actions={<Button>Action</Button>} />
      <Status tone="success" label="Ready" /><Notice tone="error">Example error</Notice>
      <Progress value={50} label="50%" /><Progress label="Loading" /><EmptyState title="Empty" />
    </Section>
  </main>;
}
createRoot(document.getElementById("root")!).render(<Stand />);
