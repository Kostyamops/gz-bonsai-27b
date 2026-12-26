// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Composer } from "./Composer";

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
