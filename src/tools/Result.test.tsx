// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToolCardView } from "../ToolCardView";
import { resultTime } from "./Result";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue([]) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
afterEach(cleanup);
it("renders result states and safe links without querying a source", () => {
  const card = { version: 1 as const, id: "1", serverId: "", kind: "calendar", title: "Calendar", fetchedAt: "2026-01-01T10:00:00Z",
    items: [{ id: "a", title: "Long title", sourceUrl: "https://example.test/event" }, { id: "b", title: "Unsafe", sourceUrl: "javascript:alert(1)" }] };
  const { rerender } = render(<ToolCardView card={card} locale="en" onAsk={() => {}} />);
  expect(screen.getByText("Long title")).toBeTruthy();
  expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.test/event");
  expect(screen.getAllByRole("link")).toHaveLength(1);
  rerender(<ToolCardView card={{ ...card, items: [], state: "error" }} locale="en" onAsk={() => {}} />);
  expect(screen.getByRole("alert").textContent).toContain("Request failed");
  rerender(<ToolCardView card={{ ...card, items: [], state: "empty" }} locale="en" onAsk={() => {}} />);
  expect(screen.getByRole("heading", { name: "No results" })).toBeTruthy();
  expect(resultTime("invalid", "en")).toBeUndefined();
});
