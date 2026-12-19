import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { palette, theme } from "../../theme";
import { rgb } from "../../test/utils";
import { ChoiceChip, FilterChip } from "./Chip";

const c = theme.color;
const look = (name: string) => screen.getByRole("button", { name }).style;

describe("ChoiceChip", () => {
  it("says which option is selected, in the markup and with an ink edge", () => {
    render(<><ChoiceChip selected>Square</ChoiceChip><ChoiceChip selected={false}>Story</ChoiceChip></>);
    expect(screen.getByRole("button", { name: "Square" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Story" })).toHaveAttribute("aria-pressed", "false");
    expect(look("Square").background).toBe(c.rail);
    expect(look("Square").border).toBe(`1px solid ${c.ink}`);
    expect(look("Story").border).toBe(`1px solid ${c.edge}`);
  });

  it("does not submit the form around it and shares the button's disabled look", async () => {
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(<form onSubmit={submit}><ChoiceChip selected={false}>7 days</ChoiceChip><ChoiceChip selected disabled>Never</ChoiceChip></form>);
    await userEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(submit).not.toHaveBeenCalled();
    expect(look("Never").opacity).toBe("0.5");
    expect(look("Never").cursor).toBe("not-allowed");
  });
});

describe("FilterChip", () => {
  it("leaves its transition to the stylesheet", () => {
    render(<FilterChip selected>All</FilterChip>);
    expect(look("All").transition).toBe("");
    expect(screen.getByRole("button", { name: "All" })).toHaveClass("filter-chip");
  });

  it("fills with its category colour when selected and keeps the text readable on a pale one", () => {
    render(<><FilterChip selected color="#ffe9a8">Pale</FilterChip><FilterChip selected color="#0f766e">Dark</FilterChip></>);
    expect(look("Pale").background).toBe(rgb("#ffe9a8"));
    expect(look("Pale").color).toBe(rgb(palette.light.ink));
    expect(look("Dark").color).toBe("rgb(255, 255, 255)");
  });

  it("reads when it is filled with one of our own inks, in either scheme", () => {
    render(<FilterChip selected color={c.inkMuted}>Uncategorized</FilterChip>);
    expect(look("Uncategorized").color).toBe(c.surface0);
  });

  it("is ink without a colour, and quiet until selected", () => {
    render(<><FilterChip selected>All</FilterChip><FilterChip selected={false} color="#0f766e">Food</FilterChip></>);
    expect(look("All").background).toBe(c.ink);
    expect(look("Food").background).toBe(c.surface0);
    expect(look("Food").color).toBe(c.inkMuted);
  });
});
