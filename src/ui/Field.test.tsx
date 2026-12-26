// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { Field, TextField, TextArea, Select, Checkbox, Switch } from "./index";

afterEach(cleanup);

it("connects unique labels, hints and errors while preserving descriptions", () => {
  render(<><span id="extra">Описание</span>
    <Field label="Путь" hint="Подсказка" error="Ошибка"><TextField aria-describedby="extra" /></Field>
    <Field label="Путь"><TextField /></Field></>);
  const [first, second] = screen.getAllByLabelText("Путь");
  expect(first.id).not.toBe(second.id);
  expect(first.getAttribute("aria-invalid")).toBe("true");
  expect(first.getAttribute("aria-describedby")).toContain("extra");
  expect(first.getAttribute("aria-describedby")).toContain(first.id + "-error");
});

it("supports controlled input, reset and disabled controls", async () => {
  const change = vi.fn();
  function Example() {
    const [value, setValue] = useState("начало");
    return <form><Field label="Текст"><TextArea value={value} onChange={(e) => { setValue(e.target.value); change(); }} /></Field>
      <button type="reset" onClick={() => setValue("начало")}>Сброс</button>
      <Field label="Выбор"><Select defaultValue="a"><option value="a">А</option><option value="b">Б</option></Select></Field>
      <Field label="Флажок"><Checkbox disabled /></Field>
      <Field label="Переключатель"><Switch /></Field>
    </form>;
  }
  render(<Example />);
  const user = userEvent.setup();
  await user.clear(screen.getByLabelText("Текст"));
  await user.type(screen.getByLabelText("Текст"), "длинный/путь");
  await user.click(screen.getByText("Сброс"));
  expect((screen.getByLabelText("Текст") as HTMLTextAreaElement).value).toBe("начало");
  await user.click(screen.getByLabelText("Флажок"));
  expect((screen.getByLabelText("Флажок") as HTMLInputElement).checked).toBe(false);
  screen.getByRole("switch").focus();
  await user.keyboard(" ");
  expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(true);
  await user.selectOptions(screen.getByLabelText("Выбор"), "b");
  expect((screen.getByLabelText("Выбор") as HTMLSelectElement).value).toBe("b");
});
