// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { EndpointSettings } from "./EndpointSettings";
afterEach(cleanup);

it("validates the port before applying it", async () => {
  const onPort = vi.fn();
  const user = userEvent.setup();
  render(<EndpointSettings locale="en" port={18081} ready={false} disabled={false} copied={false} onCopy={vi.fn()} onPort={onPort} />);
  const port = screen.getByRole("spinbutton", { name: "Port" });
  await user.clear(port); await user.type(port, "12");
  await user.click(screen.getByRole("button", { name: "Save port" }));
  expect(onPort).not.toHaveBeenCalled();
  await user.clear(port); await user.type(port, "19000");
  await user.click(screen.getByRole("button", { name: "Save port" }));
  expect(onPort).toHaveBeenCalledWith(19000);
});
