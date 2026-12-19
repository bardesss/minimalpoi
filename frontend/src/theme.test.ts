import { describe, expect, it } from "vitest";
import { palette, tintFromColor, routeDayPalette, routeDayPaint } from "./theme";

describe("theme", () => {
  it("derives a light tint mixed 85% toward white", () => {
    // (225,87,76) -> (251,230,228)
    expect(tintFromColor("#E1574C")).toBe("#fbe6e4");
  });

  it("normalizes shorthand and casing", () => {
    expect(tintFromColor("#fff")).toBe("#ffffff");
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
