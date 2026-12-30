import { describe, expect, it } from "vitest";
// Vite raw import gives the stylesheet text so we can assert the rules exist
// (jsdom does not apply @media CSS to computed styles, so a content assertion
// is the practical regression guard for these CSS-only fixes).
import css from "./index.css?raw";
import { cssName, palette, routeDayPalette, scrim, theme, type ThemeColor } from "./theme";

describe("index.css mobile ergonomics", () => {
  it("bumps inputs to 16px under the mobile media query (iOS zoom fix)", () => {
    // A @media (max-width: 768px) block sets input/textarea/select font-size:16px !important.
    const mobileBlocks = css.match(/@media[^{]*max-width:\s*768px[^{]*\{[\s\S]*?\}\s*\}/g) ?? [];
    const has16 = mobileBlocks.some((b) => /font-size:\s*16px\s*!important/.test(b) && /input/.test(b));
    expect(has16).toBe(true);
  });

  it("sets overscroll-behavior to stop pull-to-refresh from inner lists", () => {
    expect(/overscroll-behavior:\s*none/.test(css)).toBe(true);
  });

  it("keeps the map credit on screen on phones, above the bottom sheet (#438)", () => {
    const mobileBlocks = css.match(/@media[^{]*max-width:\s*768px[^{]*\{[\s\S]*?\}\s*\}/g) ?? [];
    const mobile = mobileBlocks.join("\n");
    expect(mobile).not.toMatch(/\.maplibregl-ctrl-bottom-right[^{]*\{[^}]*display:\s*none/);
    expect(mobile).toMatch(/\.maplibregl-ctrl-bottom-right\s*\{[^}]*bottom:\s*var\(--map-covered-bottom/);
  });

  it("makes room for the map credit on phones when little of the map is left (#445)", () => {
    const mobile = (css.match(/@media[^{]*max-width:\s*768px[^{]*\{[\s\S]*?\}\s*\}/g) ?? []).join("\n");
    expect(mobile).toMatch(/\[data-nearly-covered\] \.maplibregl-ctrl-top-right\s*\{[^}]*display:\s*none/);
    expect(mobile).toMatch(/\[data-nearly-covered\] \.maplibregl-ctrl-attrib\s*\{[^}]*max-width:/);
  });

  it("puts the map credit beside the map buttons on short phone screens (#445)", () => {
    expect(css).toMatch(/@media \(max-width: 768px\) and \(max-height: 415px\)\s*\{\s*\.maplibregl-ctrl-bottom-right\s*\{[^}]*right:/);
  });
});

const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
const ruleFor = (selector: string) => rules.filter((r) => r.sel.split(",").some((s) => s.trim() === selector)).map((r) => r.body).join(";");

describe("index.css identity", () => {
  it("keeps every hover look to devices that hover, so none sticks after a tap", () => {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const outside = plain.replace(/@media \(hover: hover\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
    expect(plain).toMatch(/\.hover-btn:not\(:disabled, \[aria-disabled="true"\]\):hover/);
    expect(outside.match(/\.hover-[^{]*:hover/g)).toBeNull();
  });

  it.each(["button:focus-visible", "a:focus-visible", "input:focus-visible", "select:focus-visible", "textarea:focus-visible"])("%s shows a 2px ring", (sel) => {
    expect(ruleFor(sel)).toContain(`outline: 2px solid ${theme.color.ink}`);
  });

  it("turns the ring light inside an ink band", () => {
    expect(ruleFor(".on-ink :focus-visible")).toContain(`outline-color: ${theme.color.onBand}`);
    expect(ruleFor(".on-ink .on-platform:focus-visible")).toContain(`outline-color: ${theme.color.onFill}`);
  });

  it("keeps the ring visible on a toast, which is filled with ink", () => {
    expect(ruleFor(".on-inverse :focus-visible")).toContain(`outline-color: ${theme.color.page}`);
  });

  it("draws the ring inside controls that a clipping parent would cut off", () => {
    for (const sel of [".ring-inside :focus-visible", ".maplibregl-ctrl-group button:focus-visible", '[role^="menuitem"]:focus-visible']) {
      expect(ruleFor(sel)).toContain("outline-offset: -2px");
    }
  });

  it("uses a light inside ring on the ink-filled segment", () => {
    for (const sel of ['.ring-inside [aria-pressed="true"]:focus-visible', '.ring-inside [aria-current="page"]:focus-visible']) {
      expect(ruleFor(sel)).toContain(`outline-color: ${theme.color.page}`);
    }
  });

  it("gives tinted buttons a hover fill that differs from their resting fill", () => {
    expect(ruleFor(".hover-tint:hover")).toContain(theme.color.line);
    for (const c of [palette.light, palette.dark]) expect(c.line).not.toBe(c.rail);
  });

  it("does not make a hovered card look selected", () => {
    expect(ruleFor(".hover-card:hover")).toContain(theme.color.edge);
  });

  it("squares off the MapLibre attribution, which ships with a pill shape", () => {
    expect(ruleFor(".maplibregl-ctrl-attrib.maplibregl-compact")).toContain("border-radius: 0");
  });

  it("takes every colour outside the definitions from a token", () => {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--c-[^;]+;/g, "");
    expect(plain.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi)).toBeNull();
    const defined = new Set([...css.matchAll(/(--c-[\w-]+):/g)].map(([, name]) => name));
    expect([...plain.matchAll(/var\((--c-[\w-]+)\)/g)].map(([, name]) => name).filter((name) => !defined.has(name))).toEqual([]);
  });

  it("casts no shadows and rounds nothing but the spinner", () => {
    expect([...css.matchAll(/box-shadow:\s*([^;]+);/g)].map(([, v]) => v).filter((v) => !v.startsWith("none"))).toEqual([]);
    expect(rules.filter((r) => /border-radius:\s*[1-9]/.test(r.body)).map((r) => r.sel)).toEqual([".app-spinner"]);
  });
});

describe("colour schemes", () => {
  const value = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(ruleFor(":root"))?.[1];

  it.each(Object.keys(palette.light) as ThemeColor[])("defines %s for both schemes", (key) => {
    expect(theme.color[key]).toBe(`var(${cssName(key)})`);
    expect(value(cssName(key))).toBe(`light-dark(${palette.light[key]}, ${palette.dark[key]})`);
  });

  it("defines the day colours and the scrim for both schemes", () => {
    routeDayPalette.light.forEach((light, i) => expect(value(`--c-day-${i}`)).toBe(`light-dark(${light}, ${routeDayPalette.dark[i]})`));
    expect(value("--c-scrim")).toBe(`light-dark(${scrim.light}, ${scrim.dark})`);
  });

  it("turns MapLibre's own controls, credits and cards along", () => {
    for (const sel of [".maplibregl-ctrl-group", ".maplibregl-popup-content"]) expect(ruleFor(sel)).toContain(`background: ${theme.color.surface0}`);
    for (const side of ["top", "bottom", "left", "right"]) expect(ruleFor(`.maplibregl-popup-anchor-${side} .maplibregl-popup-tip`)).toContain(theme.color.surface0);
    // MapLibre colours these two with two classes, which one class does not beat.
    expect(ruleFor(".maplibregl-ctrl.maplibregl-ctrl-attrib")).toContain("background-color: var(--c-credit)");
    expect(ruleFor(".maplibregl-ctrl.maplibregl-ctrl-attrib.maplibregl-compact")).toContain(`background-color: ${theme.color.surface0}`);
    expect(ruleFor(".maplibregl-ctrl button:not(:disabled):hover")).toContain("var(--c-map-hover)");
    // The icons are black images: inverted in both ways the page can be dark.
    const icon = ".maplibregl-ctrl-icon";
    for (const sel of [`:root:not([data-scheme="light"]) ${icon}`, `:root[data-scheme="dark"] ${icon}`]) expect(ruleFor(sel)).toContain("filter: invert(1)");
    // That filter also turns the ring on the credits button, so it starts from the opposite colour.
    const credits = ".maplibregl-ctrl-attrib-button:focus-visible";
    for (const sel of [`:root:not([data-scheme="light"]) ${credits}`, `:root[data-scheme="dark"] ${credits}`]) expect(ruleFor(sel)).toContain(`outline-color: ${theme.color.page}`);
  });

  it("lightens placeholders in dark, where the browser keeps its own grey", () => {
    for (const root of [':root:not([data-scheme="light"])', ':root[data-scheme="dark"]']) expect(ruleFor(`${root} ::placeholder`)).toContain(`color: ${theme.color.inkMuted}`);
  });

  it("follows the system unless a scheme was chosen", () => {
    expect(ruleFor(":root")).toContain("color-scheme: light dark");
    expect(ruleFor(':root[data-scheme="light"]')).toContain("color-scheme: light;");
    expect(ruleFor(':root[data-scheme="dark"]')).toContain("color-scheme: dark");
  });
});
