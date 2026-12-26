// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Composer } from "./Composer";
import { ComposerAttachments } from "./ComposerAttachments";
import userEvent from "@testing-library/user-event";

afterEach(cleanup);
it("preserves IME and multiline input and guards repeated submission", async () => {
  let complete = () => {};
  const send = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
  render(<Composer value="Hello" onChange={() => {}} onSend={send} disabled={false} placeholder="Message" actions={null} />);
  const input = screen.getByRole("textbox");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenCalledTimes(1);
  complete();
});

it.each([true,false])("keeps document and attachment permissions separate and restores focus (%s)", async filesDisabled => {
  const user = userEvent.setup();
  render(<ComposerAttachments locale="ru" filesDisabled={filesDisabled} docsDisabled={!filesDisabled}
    onFiles={vi.fn()} onDocs={vi.fn()} />);
  const trigger = screen.getByRole("button");
  await user.click(trigger);
  const buttons = within(screen.getByRole("dialog")).getAllByRole("button") as HTMLButtonElement[];
  expect(buttons.map(b => b.disabled)).toEqual([filesDisabled,!filesDisabled]);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
