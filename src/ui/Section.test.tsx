// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Button, Row, Status, Notice, Progress, Section, PageHeader, EmptyState } from "./index";

afterEach(cleanup);
it("renders independent actions and wraps long content", () => {
  render(<><PageHeader title="Каталог" /><Section title="Модели">
    <Row title={"ОченьДлинноеИмя".repeat(12)} actions={<><Button>Запуск</Button><Button>Удалить</Button></>} />
    <Status tone="success" label="Готово" />
    <Notice tone="error" action={<Button>Повторить</Button>}>https://example.test/long/path</Notice>
    <EmptyState title="Пусто" />
  </Section></>);
  expect(screen.getByRole("heading", { name: "Каталог" })).toBeTruthy();
  expect(screen.getAllByRole("button")).toHaveLength(3);
  expect(screen.getByRole("alert").textContent).toContain("https://");
  expect(screen.getByText("Готово")).toBeTruthy();
});
it("exposes determinate and indeterminate progress", () => {
  const { rerender } = render(<Progress label="Загрузка" value={0} />);
  for (const value of [0, 50, 100]) {
    rerender(<Progress label="Загрузка" value={value} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(String(value));
  }
  rerender(<Progress label="Загрузка" />);
  expect(screen.getByRole("progressbar").hasAttribute("aria-valuenow")).toBe(false);
});
