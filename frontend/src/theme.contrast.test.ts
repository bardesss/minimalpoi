import { ghostButtonStyle, inputStyle, theme, type ThemeColor } from "./theme";
import { contrastRatio, readableOn } from "./lib/contrast";

const c = theme.color;
const LIGHT = ["surface0", "page", "rail"] as const;
const BANDS = ["ink", "inkRaised"] as const;

/** Every colour token has a declared job, so a new one cannot skip this file. */
const TEXT: ThemeColor[] = ["ink", "inkRaised", "inkSoft", "inkMuted", "delay", "primary", "primaryHover", "textPrimary", "textBody", "textSecondary", "textMuted", "textPlaceholder", "textCoord", "textInputIcon", "deepIndigoText", "link", "starActive", "dangerText", "fallbackPin"];
const CONTROL_BORDER: ThemeColor[] = ["edge", "ink", "delay", "borderStd", "starInactive", "dangerBorder"];
const SURFACE: ThemeColor[] = ["surface0", "surface1", "page", "pageBg", "rail", "tintBg", "mapBg"];
/** Decorative separators: WCAG 1.4.11 does not apply. Place cards and rows use them too; their text identifies them. */
const DIVIDER: ThemeColor[] = ["line", "borderSubtle", "borderCard", "tintBorder"];
/** Fills that carry ink text. */
const FILL: ThemeColor[] = ["platform", "live"];

const onLight = (keys: ThemeColor[]) => keys.flatMap((fg) => LIGHT.map((bg) => [fg, bg] as const));

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#fff", "#FFFFFF")).toBe(1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});

describe("token contrast", () => {
  it("classifies every colour token", () => {
    const known = new Set<string>([...TEXT, ...CONTROL_BORDER, ...SURFACE, ...DIVIDER, ...FILL]);
    expect(Object.keys(c).filter((k) => !known.has(k))).toEqual([]);
  });

  it.each(onLight(TEXT))("%s text on %s reaches 4.5:1", (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(onLight(CONTROL_BORDER))("%s border on %s reaches 3:1", (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });

  it.each(BANDS.flatMap((bg) => (["surface0", "page", "line"] as const).map((fg) => [fg, bg] as const)))("%s text on the %s band reaches 4.5:1", (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(FILL)("ink text on %s reaches 4.5:1", (bg) => {
    expect(contrastRatio(c.ink, c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it("white text on danger and live graphics on white hold", () => {
    expect(contrastRatio(c.surface0, c.delay)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.live, c.surface0)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the ramps in the order their names promise", () => {
    const onWhite = (k: ThemeColor) => contrastRatio(c[k], c.surface0);
    const base = (["ink", "inkRaised", "inkSoft", "inkMuted"] as const).map(onWhite);
    for (let i = 1; i < base.length; i++) expect(base[i]).toBeLessThan(base[i - 1]);
    const text = (["textPrimary", "textBody", "textSecondary", "textMuted", "textPlaceholder"] as const).map(onWhite);
    for (let i = 1; i < text.length; i++) expect(text[i]).toBeLessThanOrEqual(text[i - 1]);
  });

  it.each([["inputStyle", inputStyle], ["ghostButtonStyle", ghostButtonStyle]])("%s draws an edge of at least 3:1", (_name, style) => {
    const color = /#[0-9a-f]{6}/i.exec(String(style.border))![0];
    for (const bg of LIGHT) expect(contrastRatio(color, c[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe("readableOn", () => {
  it("keeps white on dark fills and switches to dark text on pale ones", () => {
    expect(readableOn("#1B2228")).toBe("#FFFFFF");
    expect(readableOn("#FFE9A8")).toBe(c.ink);
  });

  it("reaches 4.5:1 on any fill a user can pick", () => {
    for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) {
      const hex = `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
      if (contrastRatio(readableOn(hex), hex) < 4.5) throw new Error(hex);
    }
  });
});

describe("shape and scales", () => {
  it("has square corners and no shadows", () => {
    expect(new Set(Object.values(theme.radius))).toEqual(new Set(["0"]));
    expect(theme).not.toHaveProperty("shadow");
    expect(theme.gradient).not.toHaveProperty("brand");
  });

  it("exposes the type and space scales", () => {
    expect(Object.values(theme.text)).toEqual([11, 12.5, 14, 16, 20, 26, 34]);
    expect(Object.values(theme.space)).toEqual([2, 4, 6, 8, 12, 16, 24, 32, 48]);
  });
});
