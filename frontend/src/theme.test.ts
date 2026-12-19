import { describe, expect, it } from "vitest";
import { palette, theme, tintFromColor, routeDayPalette, routeDayPaint } from "./theme";

describe("theme", () => {
  it("mixes a tint into the panel, so it follows the scheme", () => {
    expect(tintFromColor("#E1574C")).toBe("color-mix(in srgb, #E1574C 15%, var(--c-surface0))");
    expect(tintFromColor(theme.color.inkMuted)).toBe("color-mix(in srgb, var(--c-ink-muted) 15%, var(--c-surface0))");
  });

  it.each(["red;position:fixed", "#fff, url(https://evil.example)", "url(https://evil.example)", "var(--c-ink);x", ""])("lets no CSS in through a category colour: %j", (color) => {
    // The API takes any text as a colour, and the card on the map builds its CSS as a string.
    expect(tintFromColor(color)).toBe(theme.color.rail);
  });
});

function contrastOnWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (L + 0.05); // (white 1.0 + .05) / (fg L + .05)
}

describe("routeDayColor", () => {
  it("cycles through the 6 route day colours", () => {
    expect(routeDayPaint(0)).toBe(routeDayPalette.light[0]);
    expect(routeDayPaint(7)).toBe(routeDayPalette.light[1]);
  });

  it("has six distinct colours", () => {
    expect(new Set(routeDayPalette.light).size).toBe(6);
  });
});

describe("contrast", () => {
  it("every route day colour meets WCAG AA on white (12px seq labels)", () => {
    for (const c of routeDayPalette.light) expect(contrastOnWhite(c), c).toBeGreaterThanOrEqual(4.5);
  });

  it("hint/coordinate text meets WCAG AA on white", () => {
    expect(contrastOnWhite(palette.light.inkMuted)).toBeGreaterThanOrEqual(4.5);
  });
});
