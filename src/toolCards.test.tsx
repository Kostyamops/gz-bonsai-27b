// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
import { ToolCardView } from "./ToolCardView";
import { safeCardUrl, type ToolCard } from "./toolCards";
import { buildPromptHistory } from "./promptHistory";
afterEach(cleanup);
const card: ToolCard = { version: 1, id: "c", serverId: "s", kind: "search", title: "Search", fetchedAt: "",
  items: Array.from({ length: 10 }, (_, i) => ({ id: String(i), title: "Item " + i, sourceUrl: "javascript:alert(1)" })) };
it("pages plain text cards and blocks unsafe links", async () => {
  render(<ToolCardView card={card} locale="en" onAsk={() => {}} />);
  expect(screen.queryByText("Item 5")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  await userEvent.click(screen.getByText("More"));
  expect(screen.getByText("Item 5")).toBeTruthy();
  expect(safeCardUrl("https://example.com")).toBe("https://example.com/");
});
it("never replays cards in prompt history", () => {
  const current = { id: "u", role: "user" as const, content: "question" };
  expect(buildPromptHistory([{ id: "c", role: "assistant", content: "", toolCard: card }], current, "")).toEqual([{ role: "user", content: "question" }]);
});
