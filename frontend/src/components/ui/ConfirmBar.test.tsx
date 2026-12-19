import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmBar from "./ConfirmBar";

function Host({ onConfirm = () => {}, pending = false }: { onConfirm?: () => void; pending?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Delete</button>
      {open && (
        <ConfirmBar
          question="Delete Family?"
          detail="Its routes stay."
          confirmLabel="Delete team"
          onConfirm={onConfirm}
          onCancel={() => setOpen(false)}
          pending={pending}
        />
      )}
    </>
  );
}
const open = () => userEvent.click(screen.getByRole("button", { name: "Delete" }));

describe("ConfirmBar", () => {
  it("asks by name, says what happens, and starts on Cancel", async () => {
    render(<Host />);
    await open();
    expect(screen.getByRole("group", { name: "Delete Family?" })).toHaveAccessibleDescription("Its routes stay.");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("acts only on its own button", async () => {
    const onConfirm = vi.fn();
    render(<Host onConfirm={onConfirm} />);
    await open();
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete team" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it.each([
    ["Cancel", () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", () => userEvent.keyboard("{Escape}")],
  ])("closes on %s and gives focus back", async (_how, leave) => {
    const onConfirm = vi.fn();
    render(<Host onConfirm={onConfirm} />);
    await open();
    await leave();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps Escape to itself, so the dialog around it stays open", async () => {
    const outer = vi.fn();
    render(<div onKeyDown={outer}><Host /></div>);
    await open();
    outer.mockClear();
    await userEvent.keyboard("{Escape}");
    expect(outer).not.toHaveBeenCalled();
  });

  it("keeps the focus on its button when the action fails", async () => {
    const { rerender } = render(<Host />);
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Delete team" }));
    rerender(<Host pending />);
    expect(screen.getByRole("button", { name: "Delete team" })).not.toHaveAttribute("disabled");
    rerender(<Host />);
    expect(screen.getByRole("button", { name: "Delete team" })).toHaveFocus();
  });

  it("cannot be confirmed twice while it runs", async () => {
    const onConfirm = vi.fn();
    render(<Host pending onConfirm={onConfirm} />);
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Delete team" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cannot be cancelled any more while it runs", async () => {
    render(<Host pending />);
    await open();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("group"), { key: "Escape" });
    expect(screen.getByRole("group")).toBeInTheDocument();
  });
});
