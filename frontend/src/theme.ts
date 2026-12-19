import type { CSSProperties } from "react";
import type { StopState } from "./lib/stopState";

/** The Departure palette: one job per colour. Contrast is checked in
 * theme.contrast.test.ts, which also fails on a colour it does not know. */
const light = {
  /** Text, marks and primary actions. */
  ink: "#1B2228",
  inkRaised: "#2B343B",
  inkSoft: "#4A555C",
  inkMuted: "#616B72",
  /** Service bands. Never a page or panel background. */
  band: "#1B2228",
  onBand: "#F2F4F5",
  /** Quiet text on a band: days already behind you on the day strip. */
  onBandMuted: "#A9B3B8",
  /** "Where you are now", and nothing else. A fill under `onFill` text. */
  platform: "#F2B705",
  /** Done, open. A fill under `onFill` text: white on it is only 3:1. */
  live: "#3FA66B",
  onFill: "#1B2228",
  /** Closed, failed, destructive. */
  delay: "#B9422B",
  rail: "#E7EBED",
  /** Dividers only. Too light to be the edge of a control, which is `edge`. */
  line: "#D5DBDE",
  edge: "#7E888D",
  /** Around anything floating, see `rule.edge`. */
  frame: "#1B2228",
  page: "#F2F4F5",
  surface0: "#FFFFFF",
} as const;

export type ThemeColor = keyof typeof light;

const dark: Record<ThemeColor, string> = {
  ink: "#EDF1F3",
  inkRaised: "#D3DADE",
  inkSoft: "#BAC4C9",
  inkMuted: "#9BA7AD",
  band: "#2B343B",
  onBand: "#F2F4F5",
  onBandMuted: "#A9B3B8",
  platform: "#F2B705",
  live: "#3FA66B",
  onFill: "#1B2228",
  delay: "#EE8069",
  rail: "#242C32",
  line: "#343E45",
  edge: "#7E8A91",
  frame: "#7E8A91",
  page: "#101418",
  surface0: "#181E23",
};

/** The values behind the tokens. Styles use `theme.color`. What is drawn rather
 * than styled (map layers, canvas, PDF) uses `palette.light` in both schemes: it
 * has to hold on any basemap, and a shared file says nothing about its viewer. */
export const palette: { light: Record<ThemeColor, string>; dark: Record<ThemeColor, string> } = { light, dark };

export const scrim = { light: "rgba(27,34,40,.5)", dark: "rgba(0,0,0,.6)" } as const;

/** `inkRaised` is `--c-ink-raised`. index.css defines them for both schemes, and
 * index.css.test.ts keeps the two files equal. */
export const cssName = (key: ThemeColor) => `--c-${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`;

const base = Object.fromEntries(Object.keys(light).map((key) => [key, `var(${cssName(key as ThemeColor)})`])) as Record<ThemeColor, string>;

const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|var\(--c-[a-z0-9-]+\))$/i;

/** 15% of a colour on the panel: the tile behind a category's icon. The colour is
 * another user's text, so anything but a hex or a token gives a plain tile. */
export function tintFromColor(color: string): string {
  if (!COLOR.test(color)) return base.rail;
  return `color-mix(in srgb, ${color} 15%, ${base.surface0})`;
}

export const theme = {
  color: base,
  font: {
    ui: "'Barlow', system-ui, sans-serif",
    /** Headings, service information and figures. */
    cond: "'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  text: { micro: 11, small: 12.5, body: 14, lead: 16, title: 20, display: 26, hero: 34 },
  space: { xxs: 2, xs: 4, sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, xxxl: 32, huge: 48 },
  radius: { pill: "0", modal: "0", card: "0", input: "0", icon: "0", tag: "0" },
  /** What separates things now that there are no shadows: `edge` around
   * anything floating, `line` between things on the same surface. */
  rule: {
    edge: `2px solid ${base.frame}`,
    line: `1px solid ${base.line}`,
  },
  /** What a dialog lays over the page, see ui/ModalShell. */
  scrim: "var(--c-scrim)",
  gradient: {
    /** Not decoration: keeps the controls readable over a photo. */
    detailHero: "linear-gradient(180deg, rgba(0,0,0,.28) 0%, rgba(0,0,0,0) 38%, rgba(0,0,0,.02) 100%)",
  },
} as const;

/** Seed colour for a new category. Route and category colours are data, not
 * chrome: this matches the backend default (`Category.color`). */
export const DEFAULT_CATEGORY_COLOR = "#4f46e5";

/** Figures that line up in columns: distances, counts, temperatures. */
export const figureStyle: CSSProperties = {
  fontFamily: theme.font.cond,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
};

/** Per-day route colours, cycled by day index. They colour the line, never a
 * plate: a plate shows its state. So none of them comes near the yellow, green
 * and red of `PLATE_LOOK`, and each clears 4.5:1 on its panel: the light ones
 * also colour the distance labels on the map. */
export const routeDayPalette = {
  light: ["#1F5FA8", "#A8326E", "#00707E", "#7A3E9D", "#6B4E2E", "#4B57C2"],
  dark: ["#5B9BE3", "#E0699F", "#2FA9B8", "#B57FD6", "#B58D63", "#8A94EE"],
} as const;

const cycle = (dayIndex: number) => {
  const n = routeDayPalette.light.length;
  return ((dayIndex % n) + n) % n;
};
/** The day's colour in the itinerary. */
export const routeDayColor = (dayIndex: number): string => `var(--c-day-${cycle(dayIndex)})`;
/** The day's colour on the map and in the share image. */
export const routeDayPaint = (dayIndex: number): string => routeDayPalette.light[cycle(dayIndex)];

/** The numbered plate per stop state, as colour tokens. The itinerary looks them
 * up in `theme.color`, the map and the share image in `palette.light`. */
export const PLATE_LOOK: Record<StopState, { fill: ThemeColor; edge: ThemeColor; text: ThemeColor }> = {
  done: { fill: "live", edge: "ink", text: "onFill" },
  now: { fill: "platform", edge: "ink", text: "onFill" },
  ahead: { fill: "surface0", edge: "ink", text: "ink" },
  unavailable: { fill: "delay", edge: "ink", text: "surface0" },
};

/** Plate geometry in CSS pixels. A stay has a heavier bottom edge. `gap` is the
 * space between the columns of an itinerary row: grip, plate, content. */
export const PLATE = { size: 26, edge: 2, stayEdge: 5, gap: 10 } as const;
