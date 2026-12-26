// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { WriteDraftForm, type WriteRequest } from "./WriteDraftForm";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const initial: WriteRequest = { profileId: "test", draft: { operation: "create_task", title: "Task", database_id: "db", due: null } };

it("requires review and invalidates confirmation after edits", async () => {
  const user = userEvent.setup();
  const prepare = vi.fn(async () => "token");
  const cancel = vi.fn(async () => {});
  const execute = vi.fn(async () => ({ url: "https://example.com/task" }));
  render(<WriteDraftForm locale="en" initial={initial} prepare={prepare} cancel={cancel} execute={execute} />);
  await user.click(screen.getByText("Review draft"));
  await screen.findByText("Confirm creation");
  expect(execute).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await user.type(screen.getByLabelText("Title"), " changed");
  expect(cancel).toHaveBeenCalledWith("token");
  expect(screen.queryByText("Confirm creation")).toBeNull();
  await user.click(screen.getByText("Review draft"));
  await screen.findByText("Confirm creation");
  await user.click(screen.getByRole("button", { name: "Confirm creation" }));
  await screen.findByText(/Created/);
  expect(execute).toHaveBeenCalledTimes(1);
});

it("does not offer an automatic retry for an uncertain outcome", async () => {
  const user = userEvent.setup();
  const execute = vi.fn(async () => { throw new Error("timeout"); });
  render(<WriteDraftForm locale="en" initial={initial} prepare={async () => "token"} cancel={async () => {}} execute={execute} />);
  await user.click(screen.getByText("Review draft"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirm creation" })).toBeTruthy());
  await user.click(screen.getByRole("button", { name: "Confirm creation" }));
  await screen.findByText(/Outcome unknown/);
  expect(screen.queryByRole("button", { name: "Review draft" })).toBeNull();
});

it("invalidates confirmation when the profile changes", async () => {
  const user = userEvent.setup();
  const cancel = vi.fn(async () => {});
  const execute = vi.fn(async () => ({}));
  const props = { locale: "en" as const, prepare: async () => "token", cancel, execute };
  const { rerender } = render(<WriteDraftForm {...props} initial={initial} />);
  await user.click(screen.getByText("Review draft"));
  await screen.findByRole("alertdialog");
  rerender(<WriteDraftForm {...props} initial={{ ...initial, profileId: "other" }} />);
  await waitFor(() => expect(cancel).toHaveBeenCalledWith("token"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(execute).not.toHaveBeenCalled();
});

it("consumes a confirmation only once and reports a refusal", async () => {
  const user = userEvent.setup();
  const execute = vi.fn(async () => { throw new Error("MCP_DENIED"); });
  render(<WriteDraftForm locale="en" initial={initial} prepare={async () => "token"} cancel={async () => {}} execute={execute} />);
  await user.click(screen.getByText("Review draft"));
  await user.dblClick(await screen.findByRole("button", { name: "Confirm creation" }));
  await screen.findByText("Could not create the entry");
  expect(execute).toHaveBeenCalledTimes(1);
});
