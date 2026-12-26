// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Button, IconButton, Icon } from "./index";

afterEach(cleanup);

describe("shared buttons", () => {
  it("defaults to button and supports explicit submit and refs", async () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const ref = createRef<HTMLButtonElement>();
    render(<form onSubmit={submit}><Button ref={ref}>Сохранить длинное название</Button><Button type="submit">Отправить</Button></form>);
    await userEvent.click(screen.getByRole("button", { name: "Сохранить длинное название" }));
    expect(ref.current?.type).toBe("button");
    expect(submit).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Отправить" }));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("handles keyboard activation once and blocks disabled and busy actions", async () => {
    const click = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<Button onClick={click}>Действие</Button>);
    await user.tab();
    await user.keyboard("{Enter} ");
    expect(click).toHaveBeenCalledTimes(2);
    rerender(<Button onClick={click} busy>Действие</Button>);
    expect(screen.getByRole("button", { name: "Действие" }).getAttribute("aria-busy")).toBe("true");
    await user.click(screen.getByRole("button"));
    rerender(<Button onClick={click} disabled>Действие</Button>);
    await user.click(screen.getByRole("button"));
    expect(click).toHaveBeenCalledTimes(2);
  });

  it("names icon buttons and hides decorative icons", () => {
    render(<><IconButton icon="panel" label="Панель" pressed /><Icon name="file" /></>);
    expect(screen.getByRole("button", { name: "Панель" }).getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });
});
