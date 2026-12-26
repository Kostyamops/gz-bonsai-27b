// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CalendarSettings } from "./CalendarSettings";
afterEach(cleanup);
it("requires a calendar and validated field mapping", async () => {
  const user = userEvent.setup();
  const save = vi.fn();
  const tools = [{ name: "calendars", inputSchema: { properties: {} } },
    { name: "events", inputSchema: { properties: { calendarId: {}, startTime: {}, endTime: {} } } }];
  render(<CalendarSettings locale="en" tools={tools} calendars={[{ id: "a", title: "Work" }]} onConnect={() => {}} onSave={save} />);
  expect((screen.getByText("Save mapping").closest("button") as HTMLButtonElement).disabled).toBe(true);
  await user.selectOptions(screen.getByLabelText("List calendars"), "calendars");
  await user.selectOptions(screen.getByLabelText("List events"), "events");
  await user.selectOptions(screen.getByLabelText("Calendar field"), "calendarId");
  await user.selectOptions(screen.getByLabelText("Start field"), "startTime");
  await user.selectOptions(screen.getByLabelText("End field"), "endTime");
  await user.click(screen.getByLabelText("Work"));
  await user.click(screen.getByText("Save mapping"));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ calendarIds: ["a"], eventsTool: "events" }));
});
