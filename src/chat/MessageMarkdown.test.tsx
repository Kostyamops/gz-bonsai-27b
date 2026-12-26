// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MarkdownMessage } from "../MarkdownMessage";

afterEach(cleanup);
it("renders safe links, tables and unfinished code without executing unsafe URLs", () => {
  render(<MarkdownMessage locale="en">{'[unsafe](javascript:alert)\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```ts\nconst x = 1'}</MarkdownMessage>);
  expect(screen.getByText("unsafe").getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
  expect(screen.getByRole("table").parentElement?.className).toBe("markdown-table-scroll");
  expect(screen.getByText("const x = 1")).toBeTruthy();
});
it("copies code with an accessible action", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<MarkdownMessage locale="en">{'```js\nhello()\n```'}</MarkdownMessage>);
  await user.click(screen.getByRole("button", { name: "Copy code" }));
  expect(writeText).toHaveBeenCalledWith("hello()\n");
  expect(screen.getByRole("button", { name: "Code copied" })).toBeTruthy();
});

it("reports clipboard denial and keeps wide tables in their own scroll region", async () => {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
  const row = "| col ".repeat(10) + "|";
  render(<MarkdownMessage locale="en">{row + "\n" + row.replaceAll("col","---") + "\n" + row + "\n\n- a\n  - b\n\n```ts\ntext"}</MarkdownMessage>);
  expect(screen.getAllByRole("columnheader")).toHaveLength(10);
  expect(screen.getAllByRole("list")).toHaveLength(2);
  await user.click(screen.getByRole("button", {name: "Copy code"}));
  expect(screen.getByRole("button", {name: "Copy failed"})).toBeTruthy();
});
