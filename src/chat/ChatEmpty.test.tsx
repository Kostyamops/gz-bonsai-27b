// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ChatEmpty } from "./ChatEmpty";

afterEach(cleanup);
it("requires an explicit action to download and shows the recommendation size", async () => {
  const install = vi.fn();
  const catalog = vi.fn();
  render(<ChatEmpty locale="ru" state="install" model="Bonsai 4B" size="1.5 GB" onPrimary={install} onCatalog={catalog} />);
  expect(screen.getByText("Bonsai 4B · 1.5 GB")).toBeTruthy();
  expect(install).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Скачать" }));
  expect(install).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Открыть модели" }));
  expect(catalog).toHaveBeenCalledTimes(1);
});
it("shows progress and no start action while downloading", () => {
  render(<ChatEmpty locale="en" state="downloading" progress={50} onCatalog={() => {}} />);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
  expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
});

it.each(["loading","install","select","downloading","start","starting","ready","stopping","runtime","unavailable","error"] as const)("preserves the empty %s state", state => {
  render(<ChatEmpty locale="ru" state={state} model="Example" onPrimary={vi.fn()} onCatalog={vi.fn()} />);
  expect(screen.getByRole("heading").textContent).toBeTruthy();
  const actions = ["loading","ready","starting","stopping"].includes(state) ? 0 : state === "install" ? 2 : 1;
  expect(screen.queryAllByRole("button")).toHaveLength(actions);
});
