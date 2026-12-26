// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { NotionSettings } from "./NotionSettings";

afterEach(cleanup);
it("saves a discovered search mapping without requiring database access", async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  const connect = vi.fn();
  render(<NotionSettings locale="en" tools={[{ name: "search", inputSchema: { properties: { query: { type: "string" } } } }]} onConnect={connect} onSave={save} />);
  expect((screen.getByText("Save mapping").closest("button") as HTMLButtonElement).disabled).toBe(true);
  await user.selectOptions(screen.getByLabelText("Search tool"), "search");
  await user.selectOptions(screen.getByLabelText("Query field"), "query");
  await user.click(screen.getByText("Save mapping"));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ searchTool: "search", queryField: "query", queryDatabaseTool: null }));
  await user.click(screen.getByText("Connect Notion"));
  expect(connect).toHaveBeenCalledWith("https://mcp.notion.com/mcp");
});
