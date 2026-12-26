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
