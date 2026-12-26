// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { Button, Menu, MenuItem, ConfirmDialog, Popover, Tooltip } from "./index";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);

it("navigates menus, skips disabled items and restores focus on Escape", async () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return <Menu label="Меню" trigger={<Button>Открыть</Button>} open={open} onOpenChange={setOpen}>
      <MenuItem>Первый</MenuItem><MenuItem disabled>Недоступно</MenuItem><MenuItem>Последний</MenuItem>
    </Menu>;
  }
  render(<StrictMode><Example /></StrictMode>);
  const user = userEvent.setup();
  await user.click(screen.getByText("Открыть"));
  expect(document.activeElement?.textContent).toBe("Первый");
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement?.textContent).toBe("Последний");
  await user.keyboard("{Home}{End}{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Открыть");
});

it("closes nested panels before dialogs and never confirms on Escape", async () => {
  const confirm = vi.fn();
  function Example() {
    const [dialog, setDialog] = useState(true);
    const [panel, setPanel] = useState(false);
    return <ConfirmDialog title="Удалить?" open={dialog} onOpenChange={setDialog} onConfirm={confirm}
      cancelLabel="Отмена" confirmLabel="Удалить">
      <Popover trigger={<Button>Параметры</Button>} open={panel} onOpenChange={setPanel}><Button>Внутри</Button></Popover>
    </ConfirmDialog>;
  }
  render(<Example />);
  const user = userEvent.setup();
  await user.click(screen.getByText("Параметры"));
  await user.keyboard("{Escape}");
  expect(screen.getByRole("alertdialog", { name: "Удалить?" })).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
});

it("guards repeated confirmation while a promise is pending", async () => {
  let finish = () => {};
  const confirm = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  render(<ConfirmDialog title="Удалить?" open onOpenChange={() => {}} onConfirm={confirm} cancelLabel="Отмена" confirmLabel="Удалить" />);
  fireEvent.click(screen.getByText("Удалить"));
  fireEvent.click(screen.getByText("Удалить"));
  expect(confirm).toHaveBeenCalledTimes(1);
  finish();
});

it("shows a tooltip on focus", async () => {
  render(<Tooltip content="Подсказка"><Button>Действие</Button></Tooltip>);
  await userEvent.tab();
  expect(screen.getByRole("tooltip").textContent).toBe("Подсказка");
});
