// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ShellNavigation } from "./ShellNavigation";

afterEach(cleanup);
it("navigates directly and exposes the current page", async () => {
  const navigate = vi.fn();
  render(<ShellNavigation current="models" onNavigate={navigate} labels={{ chat: "Чат", models: "Модели", integrations: "Интеграции" }} />);
  expect(screen.getByRole("button", { name: "Модели" }).getAttribute("aria-current")).toBe("page");
  await userEvent.click(screen.getByRole("button", { name: "Чат" }));
  expect(navigate).toHaveBeenCalledWith("chat");
});
