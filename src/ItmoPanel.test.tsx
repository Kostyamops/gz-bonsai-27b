// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ItmoPanel } from "./ItmoPanel";

const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: ipc.invoke }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("requires consent before saving and reads directly without a model", async () => {
  const user = userEvent.setup();
  ipc.invoke.mockImplementation(async (command: string) => {
    if (command === "itmo_profile") return null;
    if (command === "itmo_suggest_command") return { command: "npx", installedCommand: false };
    if (command === "itmo_read") return { version: 1, kind: "schedule", items: [
      { id: "1", title: "Test class", date: "2030-01-02", time: "10:00", room: "101" },
    ] };
  });
  render(<ItmoPanel locale="en" available />);
  await user.click(screen.getByText("ITMO"));
  await screen.findByText("Save profile");
  expect((screen.getByRole("button", { name: "Save profile" }) as HTMLButtonElement).disabled).toBe(true);
  expect(ipc.invoke.mock.calls.some(([name]) => name === "itmo_check" || name === "itmo_read")).toBe(false);
  await user.click(screen.getByLabelText(/Allow this command/));
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Profile saved.");
  await user.click(screen.getByText("Classes today"));
  await screen.findByText("Test class");
  expect(ipc.invoke).toHaveBeenCalledWith("itmo_read", { action: "today" });
  expect(ipc.invoke.mock.calls.filter(([name]) => name === "itmo_read")).toHaveLength(1);
});

it("shows a sign-in message on an expired session", async () => {
  const user = userEvent.setup();
  ipc.invoke.mockImplementation(async (command: string) => {
    if (command === "itmo_profile") return { command: "itmo-mcp", installedCommand: true };
    if (command === "itmo_read") throw new Error("ITMO_AUTH");
  });
  render(<ItmoPanel locale="en" available />);
  await user.click(screen.getByText("ITMO"));
  await user.click(await screen.findByText("Points"));
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("session expired"));
});
