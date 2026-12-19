import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { theme } from "../../theme";
import CloseButton from "./CloseButton";
import SectionLabel from "./SectionLabel";

describe("SectionLabel", () => {
  it("is a paragraph in spaced capitals", () => {
    render(<SectionLabel>Reviews</SectionLabel>);
    const el = screen.getByText("Reviews");
    expect(el.tagName).toBe("P");
    expect(el.style.textTransform).toBe("uppercase");
    expect(el.style.color).toBe(theme.color.inkMuted);
  });

  it("labels a control when it is given one", async () => {
    render(<><SectionLabel htmlFor="pw">Password</SectionLabel><input id="pw" /></>);
    await userEvent.click(screen.getByText("Password"));
    expect(screen.getByRole("textbox", { name: "Password" })).toHaveFocus();
  });
});

describe("CloseButton", () => {
  it("is named Close, calls back, and does not submit the form around it", async () => {
    const close = vi.fn();
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(<form onSubmit={submit}><CloseButton size={44} onClick={close} /></form>);
    const button = screen.getByRole("button", { name: "Close" });
    await userEvent.click(button);
    expect(close).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
    expect(button.style.width).toBe("44px");
  });
});
