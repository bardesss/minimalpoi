import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { stubPhoneWidth } from "../../test/utils";
import { theme } from "../../theme";
import ModalShell, { type ModalShellProps } from "./ModalShell";

type Options = Partial<Omit<ModalShellProps, "label" | "labelledBy">>;

function shell(props: Options = {}) {
  return (
    <ModalShell label="Demo" onClose={() => {}} desktopWidth={500} {...props}>
      <button>first</button>
      <input aria-label="Field" />
      <button>last</button>
    </ModalShell>
  );
}
const card = () => screen.getByRole("dialog", { name: "Demo" });
const backdrop = () => card().parentElement as HTMLElement;

let width = stubPhoneWidth(false);
function open(props: Options = {}, phone = false) {
  width.restore();
  width = stubPhoneWidth(phone);
  return render(shell(props));
}
afterEach(() => width.restore());

describe("ModalShell", () => {
  it("portals to document.body, outside a transformed ancestor", () => {
    const { container } = render(<div style={{ transform: "translateY(100px)" }}>{shell()}</div>);
    expect(container.contains(card())).toBe(false);
    expect(document.body.contains(card())).toBe(true);
  });

  it("names the card, not the backdrop, as the dialog", () => {
    open({ backdropProps: { "data-testid": "bd" } });
    expect(card()).toHaveAttribute("aria-modal", "true");
    expect(backdrop()).toBe(screen.getByTestId("bd"));
    expect(backdrop()).not.toHaveAttribute("role");
  });

  it("can take its name from a heading", () => {
    render(<ModalShell labelledBy="title" onClose={() => {}}><h2 id="title">From the heading</h2></ModalShell>);
    expect(screen.getByRole("dialog", { name: "From the heading" })).toBeInTheDocument();
  });

  it("closes on Escape, Back and a backdrop click, but not on a card click", () => {
    const onClose = vi.fn();
    open({ onClose });
    fireEvent.click(screen.getByText("first"));
    fireEvent.click(card());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(backdrop());
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("lays the one tint and blur over the page", () => {
    open();
    expect(backdrop()).toHaveStyle({ background: theme.scrim, backdropFilter: "blur(2px)" });
    expect(backdrop().style.animation).toContain("fadeIn");
  });
});

describe("ModalShell layouts", () => {
  it.each([
    ["sheet", true, { width: "100%", maxHeight: "92vh" }, "flex-end", "sheetUp"],
    ["sheet", false, { width: "500px", maxHeight: "90vh" }, "center", "popIn"],
    ["fullscreen", true, { width: "100%", height: "100%" }, "stretch", "fadeIn"],
    ["fullscreen", false, { width: "500px", maxHeight: "90vh" }, "center", "popIn"],
    ["docked", true, { width: "100%", maxHeight: "92vh" }, "flex-end", "sheetUp"],
  ] as const)("%s, phone: %s", (layout, phone, frame, align, animation) => {
    open({ layout }, phone);
    // The inline style: jsdom computes vh into px.
    expect(card().style).toMatchObject(frame);
    expect(backdrop().style.alignItems).toBe(align);
    expect(card().style.animation).toContain(animation);
  });

  it("center leaves the size to the caller", () => {
    open({ cardStyle: { width: 320 } }, true);
    expect(card()).toHaveStyle({ width: "320px" });
    expect(card().style.maxHeight).toBe("");
    expect(backdrop().style.alignItems).toBe("center");
  });

  it("docked is a column beside the page on desktop, below the other dialogs and never modal", () => {
    const onClose = vi.fn();
    open({ layout: "docked", zIndex: 2000, onClose });
    expect(backdrop()).toHaveStyle({ position: "fixed", left: "0px", width: "500px", zIndex: "1500" });
    expect(backdrop().style.right).toBe("");
    expect(backdrop().style.background).toBe("");
    expect(card()).toHaveStyle({ height: "100%" });
    expect(card()).toHaveAttribute("aria-modal", "false");
    fireEvent.click(backdrop());
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(["sheet", "fullscreen", "docked"] as const)("%s keeps what was typed when the width changes", (layout) => {
    open({ layout }, true);
    const field = screen.getByLabelText("Field") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "typed" } });
    width.setPhone(false);
    expect(card()).toHaveStyle({ width: layout === "docked" ? "100%" : "500px" });
    expect(screen.getByLabelText("Field")).toBe(field);
    width.setPhone(true);
    expect(screen.getByLabelText("Field")).toBe(field);
    expect(field.value).toBe("typed");
  });
});

describe("ModalShell that is not modal", () => {
  const props = { layout: "sheet", modal: false } as const;

  it("has no tint or blur and lets presses through around the card", () => {
    open(props, true);
    expect(backdrop().style.background).toBe("");
    expect(backdrop().style.backdropFilter).toBe("");
    expect(backdrop().style.pointerEvents).toBe("none");
    expect(card().style.pointerEvents).toBe("auto");
    expect(card()).toHaveAttribute("aria-modal", "false");
  });

  it("stays open on a click outside, but still closes on Escape and Back", () => {
    const onClose = vi.fn();
    open({ ...props, onClose }, true);
    fireEvent.click(backdrop());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("does not hold Tab, while a modal one does", () => {
    const { rerender } = open(props, true);
    screen.getByText("last").focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByText("last")).toHaveFocus();

    rerender(shell({ ...props, modal: true }));
    screen.getByText("last").focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByText("first")).toHaveFocus();
  });

  it("follows `modal` while it is open", () => {
    const onClose = vi.fn();
    const { rerender } = open({ ...props, modal: true, onClose }, true);
    rerender(shell({ ...props, onClose }));
    fireEvent.click(backdrop());
    expect(onClose).not.toHaveBeenCalled();
  });
});
