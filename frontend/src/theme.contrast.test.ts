import { PLATE_LOOK, palette, routeDayPalette, theme, type ThemeColor } from "./theme";
import { buttonStyle, controlStyle } from "./components/ui/styles";
import { contrastRatio, readableOn } from "./lib/contrast";

const SURFACES = ["surface0", "page", "rail"] as const;

/** Every colour token has a declared job, so a new one cannot skip this file. */
const TEXT: ThemeColor[] = ["ink", "inkRaised", "inkSoft", "inkMuted", "delay"];
const CONTROL_BORDER: ThemeColor[] = ["edge", "ink", "delay", "frame"];
/** Decorative separators: WCAG 1.4.11 does not apply. Place cards and rows use them too; their text identifies them. */
const DIVIDER: ThemeColor[] = ["line"];
/** Fills that carry `onFill` text. */
const FILL: ThemeColor[] = ["platform", "live"];
/** Fills that carry `surface0` text: primary buttons, toasts, the selected segment. */
const INVERSE: ThemeColor[] = ["ink", "inkRaised", "delay"];
const ON_BAND: ThemeColor[] = ["onBand", "onBandMuted"];

const onSurfaces = (keys: ThemeColor[]) => keys.flatMap((fg) => SURFACES.map((bg) => [fg, bg] as const));

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#fff", "#FFFFFF")).toBe(1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});

it("classifies every colour token", () => {
  const known = new Set<string>([...TEXT, ...CONTROL_BORDER, ...SURFACES, ...DIVIDER, ...FILL, ...ON_BAND, "band", "onFill"]);
  expect(Object.keys(palette.light).filter((k) => !known.has(k))).toEqual([]);
  expect(Object.keys(palette.dark)).toEqual(Object.keys(palette.light));
});

it("keeps the light scheme as it was before there was a dark one", () => {
  expect(palette.light).toEqual({
    ink: "#1B2228", inkRaised: "#2B343B", inkSoft: "#4A555C", inkMuted: "#616B72",
    band: "#1B2228", onBand: "#F2F4F5", onBandMuted: "#A9B3B8",
    platform: "#F2B705", live: "#3FA66B", onFill: "#1B2228", delay: "#B9422B",
    rail: "#E7EBED", line: "#D5DBDE", edge: "#7E888D", frame: "#1B2228", page: "#F2F4F5", surface0: "#FFFFFF",
  });
  expect(routeDayPalette.light).toEqual(["#1F5FA8", "#A8326E", "#00707E", "#7A3E9D", "#6B4E2E", "#4B57C2"]);
});

describe.each(["light", "dark"] as const)("token contrast, %s", (scheme) => {
  const c = palette[scheme];

  it.each(onSurfaces(TEXT))("%s text on %s reaches 4.5:1", (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(onSurfaces(CONTROL_BORDER))("%s border on %s reaches 3:1", (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });

  it.each(ON_BAND)("%s text on a band reaches 4.5:1", (fg) => {
    expect(contrastRatio(c[fg], c.band)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(FILL)("text on %s reaches 4.5:1", (bg) => {
    expect(contrastRatio(c.onFill, c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(INVERSE)("surface0 text on %s reaches 4.5:1", (bg) => {
    expect(contrastRatio(c.surface0, c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(Object.entries(PLATE_LOOK))("the number on a %s plate reaches 4.5:1 and its edge 3:1", (_state, look) => {
    expect(contrastRatio(c[look.text], c[look.fill])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c[look.edge], c.surface0)).toBeGreaterThanOrEqual(3);
  });

  it("draws the route line so it holds on a panel", () => {
    expect(contrastRatio(c.live, c.surface0)).toBeGreaterThanOrEqual(3);
    for (const day of routeDayPalette[scheme]) expect(contrastRatio(day, c.surface0), day).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the day colours apart from the plate states", () => {
    const fills = Object.values(PLATE_LOOK).map((look) => c[look.fill].toLowerCase());
    for (const day of routeDayPalette[scheme]) expect(fills).not.toContain(day.toLowerCase());
  });

  it("keeps the ink ramp in the order its names promise", () => {
    const ramp = (["ink", "inkRaised", "inkSoft", "inkMuted"] as const).map((k) => contrastRatio(c[k], c.surface0));
    for (let i = 1; i < ramp.length; i++) expect(ramp[i]).toBeLessThan(ramp[i - 1]);
  });
});

it.each([["controls", controlStyle(), "edge"], ["ghost buttons", buttonStyle("ghost"), "edge"], ["danger buttons", buttonStyle("danger"), "delay"]] as const)("%s draw their edge with a control edge token", (_name, style, token) => {
  expect(style.border).toBe(`1px solid ${theme.color[token]}`);
  expect(CONTROL_BORDER).toContain(token);
});

describe("readableOn", () => {
  it("keeps white on dark fills and switches to dark text on pale ones", () => {
    expect(readableOn("#1B2228")).toBe("#FFFFFF");
    expect(readableOn("#FFE9A8")).toBe(palette.light.ink);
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
