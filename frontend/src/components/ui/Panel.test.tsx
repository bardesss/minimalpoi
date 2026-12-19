import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import css from "../../index.css?raw";
import { theme } from "../../theme";
import Band from "./Band";
import Panel from "./Panel";

const c = theme.color;

describe("Panel", () => {
  it("is white with a thin line, and an ink edge when it floats", () => {
    render(<><Panel data-testid="row" /><Panel data-testid="menu" edge="ink" /><Panel data-testid="bare" edge="none" /></>);
    expect(screen.getByTestId("row").style.background).toBe(c.surface0);
    expect(screen.getByTestId("row").style.border).toBe(`1px solid ${c.line}`);
    expect(screen.getByTestId("menu").style.border).toBe(`2px solid ${c.frame}`);
    expect(screen.getByTestId("bare").style.border).toBe("");
  });

  it("lets a call site override one side", () => {
    render(<Panel data-testid="p" edge="none" style={{ borderRight: theme.rule.edge }} />);
    expect(screen.getByTestId("p").style.borderRight).toBe(`2px solid ${c.frame}`);
  });
});

describe("Panel inside a Band", () => {
  it("keeps ink text, such as the account menu that opens from the header", () => {
    render(<Band><Panel><span>Admin</span></Panel></Band>);
    expect(getComputedStyle(screen.getByText("Admin")).color).toBe(c.ink);
  });
});

describe("Band", () => {
  it("carries readable text and the light focus ring", () => {
    render(<Band className="extra">Title</Band>);
    const band = screen.getByText("Title");
    expect(band).toHaveClass("on-ink", "extra");
    expect(band.style.background).toBe(c.band);
    expect(band.style.color).toBe(c.onBand);
    expect(css).toContain(`.on-ink :focus-visible { outline-color: ${c.onBand}; }`);
  });
});
