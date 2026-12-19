/** Rounds a coordinate to 6 decimal places (~0.11 m) — enough precision for
 * any POI, and tidier than the raw float a click or GPS fix produces. */
export function roundCoord(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Great-circle distance in km (haversine). Accurate enough for ordering and
 * nearest-neighbour heuristics; not for precise mileage. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Parse a single coordinate field into a finite number, or null when it isn't
// usable. Accepts a decimal comma ("52,3676") as long as it's a lone value —
// so a pasted "lat, lng" pair (handled by parseCoordPair) isn't mistaken for
// one number.
export function parseCoord(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const normalized = /^-?\d+,\d+$/.test(s) ? s.replace(",", ".") : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

// A "lat, lng" pair pasted into one field → the two numbers. Only splits when
// it's unambiguous: separated by whitespace, or dot-decimals split by a comma.
// A lone "52,3676" stays a decimal-comma value.
export function parseCoordPair(raw: string): { lat: number; lng: number } | null {
  const s = raw.trim();
  if (!/\s/.test(s) && !(s.includes(".") && s.includes(","))) return null;
  const m = s.match(/^(-?\d+(?:[.,]\d+)?)\s*[,\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const lat = parseCoord(m[1]);
  const lng = parseCoord(m[2]);
  return lat != null && lng != null ? { lat, lng } : null;
}

const COORD = {
  lat: { what: "latitude", example: "52.3676", max: 90 },
  lng: { what: "longitude", example: "4.9041", max: 180 },
};

/** What is wrong with a typed latitude or longitude, or null. */
export function coordError(raw: string, axis: "lat" | "lng"): string | null {
  const { what, example, max } = COORD[axis];
  const n = parseCoord(raw);
  if (n === null) return `Enter a ${what}, e.g. ${example}`;
  return Math.abs(n) > max ? `${what[0].toUpperCase()}${what.slice(1)} runs from -${max} to ${max}` : null;
}
