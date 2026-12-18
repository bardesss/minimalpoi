import { describe, expect, it } from "vitest";
import { SHARE_FORMATS } from "./shareFormats";
import { shareLayout } from "./shareLayout";

describe("shareLayout", () => {
  it("keeps every element inside the canvas for all formats", () => {
    for (const spec of SHARE_FORMATS) {
      const L = shareLayout(spec);
      expect(L.width).toBe(spec.width);
      expect(L.height).toBe(spec.height);
      // logo and stats sit within bounds
      expect(L.logo.x).toBeGreaterThanOrEqual(0);
      expect(L.logo.y + L.logo.size).toBeLessThanOrEqual(spec.height);
      expect(L.stats.y).toBeLessThanOrEqual(spec.height);
      expect(L.title.x + L.title.maxWidth).toBeLessThanOrEqual(spec.width);
      expect(L.dates.y).toBeLessThanOrEqual(spec.height);
      expect(L.wordmark.fontSize).toBeLessThanOrEqual(L.logo.size);   // the plate is logo.size high
      expect(L.stats.y).toBeLessThanOrEqual(spec.height);
      expect(L.stats.x + L.stats.gap * 2).toBeLessThanOrEqual(spec.width);   // 3 stat cells at x, x+gap, x+2*gap
      expect(L.scrimHeight).toBeLessThanOrEqual(spec.height);
      expect(L.topScrimHeight).toBeLessThanOrEqual(spec.height);
      expect(L.margin).toBeGreaterThan(0);
      // Brand sits at the top, the title clears it, and the stats strip stays in
      // the bottom band — so the logo never overlaps the trip info.
      expect(L.logo.y).toBe(L.margin);
      expect(L.title.y - L.title.fontSize).toBeGreaterThanOrEqual(L.logo.y + L.logo.size);
      expect(L.dates.y).toBeLessThan(L.stats.y);
    }
  });
});
