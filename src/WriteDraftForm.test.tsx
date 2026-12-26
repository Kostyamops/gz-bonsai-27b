// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { WriteDraftForm, type WriteRequest } from "./WriteDraftForm";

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
