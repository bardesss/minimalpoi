import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun,
  type LucideIcon,
} from "lucide-react";

/** A WMO weather code rendered as an icon plus a short human label. */
export interface WeatherLook {
  icon: LucideIcon;
  label: string;
}

// WMO 4677 codes as Open-Meteo reports them, collapsed to the eight icons we
// import by name (so the bundler pulls in these and not the whole lucide set).
// Ranges rather than one entry per code: the sub-codes within a group differ by
// intensity, which the icon does not distinguish.
const TABLE: { from: number; to: number; look: WeatherLook }[] = [
  { from: 0, to: 0, look: { icon: Sun, label: "Clear" } },
  { from: 1, to: 2, look: { icon: CloudSun, label: "Partly cloudy" } },
  { from: 3, to: 3, look: { icon: Cloud, label: "Overcast" } },
  { from: 45, to: 48, look: { icon: CloudFog, label: "Fog" } },
  { from: 51, to: 57, look: { icon: CloudDrizzle, label: "Drizzle" } },
  { from: 61, to: 67, look: { icon: CloudRain, label: "Rain" } },
  { from: 71, to: 77, look: { icon: CloudSnow, label: "Snow" } },
  { from: 80, to: 82, look: { icon: CloudRain, label: "Showers" } },
  { from: 85, to: 86, look: { icon: CloudSnow, label: "Snow showers" } },
  { from: 95, to: 99, look: { icon: CloudLightning, label: "Thunderstorm" } },
];

const UNKNOWN: WeatherLook = { icon: Cloud, label: "Unknown" };

/** Icon and label for a WMO code. An unmapped code falls back to a neutral
 * cloud and "Unknown" rather than throwing, so a code Open-Meteo adds later
 * still renders something sensible. */
export function weatherLook(code: number): WeatherLook {
  if (!Number.isFinite(code)) return UNKNOWN;
  for (const row of TABLE) {
    if (code >= row.from && code <= row.to) return row.look;
  }
  return UNKNOWN;
}

/** `24° / 13°`, or just one side when the other is missing. Empty when both
 * are, which is what keeps a forecast with no temperatures from rendering a
 * stray slash. */
export function formatTemps(maxC: number | null, minC: number | null): string {
  const hi = maxC == null ? null : `${Math.round(maxC)}°`;
  const lo = minC == null ? null : `${Math.round(minC)}°`;
  if (hi && lo) return `${hi} / ${lo}`;
  return hi ?? lo ?? "";
}
