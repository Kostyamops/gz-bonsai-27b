// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: ipc.invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
import { Integrations } from "./Integrations";
afterEach(cleanup);
it("requires a review and consent before saving a command", async () => {
  ipc.invoke.mockImplementation(async (name: string) => {
    if (name === "mcp_preview_import") return [{ name: "test", command: "node", args: ["server.js"], envNames: [] }];
    return [];
  });
  const user = userEvent.setup();
  render(<Integrations locale="en" available />);
  await user.type(screen.getByLabelText("Name"), "test");
  await user.type(screen.getByLabelText("Executable"), "node");
  await user.click(screen.getByText("Review configuration"));
  const save = (await screen.findByText("Save connection")).closest("button") as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  await user.click(screen.getByRole("checkbox", { name: /approve running/ }));
  await user.click(save);
  await waitFor(() => expect(ipc.invoke).toHaveBeenCalledWith("mcp_import", expect.objectContaining({ confirmed: true })));
});

it("does not call native commands when unavailable", () => {
  ipc.invoke.mockClear();
  const { container } = render(<Integrations locale="ru" available={false} />);
  expect(container.textContent).toBe("");
  expect(ipc.invoke).not.toHaveBeenCalled();
});
