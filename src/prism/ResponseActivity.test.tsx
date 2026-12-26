// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResponseActivity } from "./ResponseActivity";

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("distinguishes preparation, chunks, pause and unmount", () => {
  vi.useFakeTimers();
  const view = render(<ResponseActivity locale="ru" length={0} />);
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Bonsai готовит ответ");
  view.rerender(<ResponseActivity locale="ru" length={5} />);
  expect(status.textContent).toBe("Bonsai пишет…");
  expect(status.dataset.receiving).toBe("true");
  act(() => vi.advanceTimersByTime(600));
  view.rerender(<ResponseActivity locale="en" length={9} />);
  act(() => vi.advanceTimersByTime(500));
  expect(status.dataset.receiving).toBe("true");
  act(() => vi.advanceTimersByTime(400));
  expect(status.dataset.receiving).toBe("false");
  expect(status.textContent).toBe("Bonsai is writing…");
  view.unmount();
  expect(screen.queryByRole("status")).toBeNull();
});
