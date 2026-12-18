import type { CSSProperties } from "react";

function parseHex(hex: string): [number, number, number] {
  let h = hex.replace("#", "").toLowerCase();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/** Mix `hex` toward white by `t` (0..1). Default 0.85 matches the reference tints. */
export function tintFromColor(hex: string, t = 0.85): string {
  const [r, g, b] = parseHex(hex);
  return `#${toHex(r + (255 - r) * t)}${toHex(g + (255 - g) * t)}${toHex(b + (255 - b) * t)}`;
}

/** The Departure palette: one job per colour. Contrast is checked in
 * theme.contrast.test.ts, which also fails on a colour it does not know. */
const base = {
  /** Service bands, text and primary actions. Never a page or panel background. */
  ink: "#1B2228",
  inkRaised: "#2B343B",
  inkSoft: "#4A555C",
  inkMuted: "#616B72",
  /** "Where you are now", and nothing else. A fill under ink text. */
  platform: "#F2B705",
  /** Done, open. A fill under ink text: white on it is only 3:1. */
  live: "#3FA66B",
  /** Closed, failed, destructive. */
  delay: "#B9422B",
  rail: "#E7EBED",
  /** Dividers only. Too light to be the edge of a control, which is `edge`. */
  line: "#D5DBDE",
  edge: "#7E888D",
  page: "#F2F4F5",
  surface0: "#FFFFFF",
} as const;

export const theme = {
  color: {
    ...base,
    // Purpose names from before the palette, kept so call sites compile.
    // Phase 2 removes them together with the style objects below.
    primary: base.ink,
    primaryHover: base.inkRaised,
    tintBg: base.rail,
    tintBorder: base.line,
    deepIndigoText: base.ink,
    pageBg: base.page,
    surface1: base.rail,
    mapBg: base.rail,
    borderSubtle: base.line,
    borderStd: base.edge,
    borderCard: base.line,
    textPrimary: base.ink,
    textBody: base.ink,
    textSecondary: base.inkSoft,
    textMuted: base.inkMuted,
    textPlaceholder: base.inkMuted,
    textInputIcon: base.inkMuted,
    textCoord: base.inkMuted,
    /** Same colour as body text, so a link also needs an underline. */
    link: base.ink,
    starActive: base.ink,
    starInactive: base.edge,
    dangerText: base.delay,
    dangerBorder: base.delay,
    fallbackPin: base.inkMuted,
  },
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
    edge: `2px solid ${base.ink}`,
    line: `1px solid ${base.line}`,
  },
  gradient: {
    /** Not decoration: keeps the controls readable over a photo. */
    detailHero: "linear-gradient(180deg, rgba(0,0,0,.28) 0%, rgba(0,0,0,0) 38%, rgba(0,0,0,.02) 100%)",
  },
} as const;

export type ThemeColor = keyof typeof theme.color;

/** Seed colour for a new category. Route and category colours are data, not
 * chrome: this matches the backend default (`Category.color`). */
export const DEFAULT_CATEGORY_COLOR = "#4f46e5";

/** Figures that line up in columns: distances, counts, temperatures. */
export const figureStyle: CSSProperties = {
  fontFamily: theme.font.cond,
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
};

export const inputStyle: CSSProperties = {
  width: "100%",
  padding: `10px ${theme.space.lg}px`,
  border: `1px solid ${theme.color.borderStd}`,
  borderRadius: theme.radius.input,
  fontFamily: theme.font.ui,
  fontSize: theme.text.body,
  background: theme.color.surface0,
  color: theme.color.textPrimary,
  boxSizing: "border-box",
};

export const monoInputStyle: CSSProperties = {
  ...inputStyle,
  fontFamily: theme.font.mono,
  fontSize: theme.text.small,
};

export const textareaStyle: CSSProperties = {
  ...inputStyle,
  resize: "vertical",
  lineHeight: 1.5,
};

export const primaryButtonStyle: CSSProperties = {
  background: theme.color.primary,
  color: theme.color.surface0,
  border: "none",
  borderRadius: theme.radius.input,
  padding: "11px 22px",
  fontFamily: theme.font.ui,
  fontWeight: 700,
  fontSize: theme.text.body,
  cursor: "pointer",
};

export const ghostButtonStyle: CSSProperties = {
  background: theme.color.surface0,
  color: theme.color.textBody,
  border: `1px solid ${theme.color.borderStd}`,
  borderRadius: theme.radius.input,
  padding: "11px 18px",
  fontFamily: theme.font.ui,
  fontWeight: 700,
  fontSize: theme.text.body,
  cursor: "pointer",
};

export const dangerButtonStyle: CSSProperties = {
  background: theme.color.surface0,
  color: theme.color.dangerText,
  border: `1px solid ${theme.color.dangerBorder}`,
  borderRadius: theme.radius.input,
  padding: "11px 16px",
  fontFamily: theme.font.ui,
  fontWeight: 700,
  fontSize: theme.text.body,
  cursor: "pointer",
};

/** The small bold caption above a form field, shared by every settings section and modal form. */
export const fieldLabelStyle: CSSProperties = {
  fontSize: theme.text.small,
  fontWeight: 700,
  color: theme.color.textBody,
  marginBottom: 6,
  display: "block",
};

/**
 * A compact toggle chip (share-modal format/variant pickers): a ghost button
 * with an ink edge while selected. Named `toggleChipStyle` rather than
 * `chipStyle` to stay distinct from TagInput's tag-pill chip.
 */
export function toggleChipStyle(active: boolean): CSSProperties {
  return {
    ...ghostButtonStyle,
    padding: "6px 12px",
    ...(active ? { border: `1px solid ${theme.color.ink}`, background: theme.color.rail } : {}),
  };
}

/** Per-day route colours, cycled by day index. Each clears 4.5:1 on white (the
 * map's 12px sequence labels are drawn in the day colour on white circles). On
 * the darker basemap, rose and amber drop to about 4.1–4.4:1 — still clear of
 * the 3:1 minimum for graphics (route lines/pins), just not the 4.5:1 text
 * threshold. These are route data, so they did not move to the station palette. */
export const routeDayColors = ["#4f46e5", "#e11d48", "#0f766e", "#b45309", "#7c3aed", "#0369a1"] as const;
export function routeDayColor(dayIndex: number): string {
  return routeDayColors[((dayIndex % routeDayColors.length) + routeDayColors.length) % routeDayColors.length];
}

/** Muted grey for days already travelled, shared by the map and the day cards. */
export const ROUTE_PASSED_COLOR = "#a8a39b";

/** A left-aligned row button for pickable search/saved results. */
export const resultButtonStyle: CSSProperties = {
  textAlign: "left",
  padding: `${theme.space.md}px 10px`,
  borderRadius: theme.radius.input,
  border: `1px solid ${theme.color.borderSubtle}`,
  background: theme.color.surface0,
  cursor: "pointer",
};
