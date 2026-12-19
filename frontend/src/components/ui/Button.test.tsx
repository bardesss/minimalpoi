import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import css from "../../index.css?raw";
import { contrastRatio } from "../../lib/contrast";
import { theme } from "../../theme";
import { rgb } from "../../test/utils";
import Button from "./Button";
import { buttonStyle, type ButtonVariant } from "./styles";

const c = theme.color;
const VARIANTS: ButtonVariant[] = ["primary", "ghost", "danger", "row"];

describe("Button", () => {
  it.each([
    ["primary", c.ink, c.surface0, null],
    ["ghost", c.surface0, c.ink, c.edge],
    ["danger", c.surface0, c.delay, c.delay],
    ["row", c.surface0, c.ink, c.edge],
  ] as const)("%s has its own fill, text and edge", (variant, fill, text, edge) => {
    render(<Button variant={variant}>Go</Button>);
    const { style } = screen.getByRole("button");
    expect(style.background).toBe(rgb(fill));
    expect(style.color).toBe(rgb(text));
    if (edge) expect(style.border).toBe(`1px solid ${rgb(edge)}`);
    else expect(style.borderStyle).toBe("none");
  });

  it("draws an edge of at least 3:1 wherever the fill is white", () => {
    for (const edge of [c.edge, c.delay]) {
      for (const bg of [c.surface0, c.page, c.rail]) expect(contrastRatio(edge, bg)).toBeGreaterThanOrEqual(3);
    }
  });

  it("is a ghost button by default and lets the caller add layout", () => {
    render(<Button className="extra" style={{ flex: "none" }}>Go</Button>);
    const btn = screen.getByRole("button");
    expect(btn.style.background).toBe(rgb(c.surface0));
    expect(btn.style.flex).toBe("0 0 auto");
    expect(btn).toHaveClass("extra", "hover-btn");
  });

  it("only submits a form when asked to", () => {
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(<form onSubmit={onSubmit}><Button>Cancel</Button><Button type="submit">Save</Button></form>);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("goes busy while pending, so a slow save cannot run twice", async () => {
    const save = vi.fn();
    function Save() {
      const [pending, setPending] = useState(false);
      return <Button pending={pending} pendingLabel="Saving…" onClick={() => { save(); setPending(true); }}>Save</Button>;
    }
    render(<Save />);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).not.toHaveAttribute("aria-busy");
    await userEvent.click(btn);
    expect(btn).toHaveTextContent("Saving…");
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(btn);
    expect(save).toHaveBeenCalledTimes(1);
  });

  // Chrome takes the focus off a disabled button, and jsdom does not. So the
  // attribute is what has to stay away.
  it("keeps the focus while pending, and ignores Enter and Space", async () => {
    const save = vi.fn();
    const { rerender } = render(<Button onClick={save}>Save</Button>);
    await userEvent.tab();
    rerender(<Button pending onClick={save}>Save</Button>);
    const btn = screen.getByRole("button");
    expect(btn).not.toHaveAttribute("disabled");
    await userEvent.keyboard("{Enter} ");
    expect(btn).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
  });

  it("does not submit its form while pending, also not by Enter in a field", async () => {
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(<form onSubmit={onSubmit}><input /><Button type="submit" pending>Save</Button></form>);
    await userEvent.click(screen.getByRole("button"));
    await userEvent.type(screen.getByRole("textbox"), "{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("stays disabled when it was not available anyway", () => {
    render(<Button disabled pending>Save</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("keeps its own label while pending when no other is given", () => {
    render(<Button pending>Delete</Button>);
    expect(screen.getByRole("button", { name: "Delete" })).toHaveAttribute("aria-busy", "true");
  });

  it.each([{ disabled: true }, { pending: true }])("looks unavailable with %o", (props) => {
    render(<Button {...props}>Go</Button>);
    expect(screen.getByRole("button")).toHaveStyle({ opacity: "0.5", cursor: "not-allowed" });
  });

  it("shows a hover colour only while it can be clicked", () => {
    expect(css).toContain('.hover-btn:not(:disabled, [aria-disabled="true"]):hover');
    expect(css).toContain('.hover-btn-primary:not(:disabled, [aria-disabled="true"]):hover');
    render(<><Button variant="primary">A</Button><Button variant="danger">B</Button></>);
    expect(screen.getByRole("button", { name: "A" })).toHaveClass("hover-btn-primary");
    expect(screen.getByRole("button", { name: "B" })).toHaveClass("hover-btn");
  });

  it("leaves the focus ring to the stylesheet", () => {
    expect(css).toMatch(/button:focus-visible[^{]*\{\s*outline: 2px solid/);
    for (const v of VARIANTS) expect(buttonStyle(v)).not.toHaveProperty("outline");
  });

  it("animates nothing outside the reduced-motion rule", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\*\s*\{[^}]*transition-duration: \.001ms !important/);
    for (const v of VARIANTS) {
      expect(buttonStyle(v)).not.toHaveProperty("transition");
      expect(buttonStyle(v)).not.toHaveProperty("animation");
    }
  });
});
