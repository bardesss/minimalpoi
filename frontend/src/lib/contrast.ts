import { palette, theme } from "../theme";

function luminance(hex: string): number {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((ch) => ch + ch).join("");
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two hex colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text colour for a fill we do not control, such as a user-picked category
 * colour. Plain black is the last resort: a band of mid tones gives neither
 * white nor ink 4.5:1, and black always clears it there. Where a place has no
 * category the fill is one of our own inks, and those carry `surface0`. */
export function readableOn(background: string): string {
  if (background.startsWith("var(")) return theme.color.surface0;
  return [palette.light.surface0, palette.light.ink].find((c) => contrastRatio(c, background) >= 4.5) ?? "#000000";
}
