import type { StyleSpecification } from "maplibre-gl";
import type { MapSettings } from "../types/api";

const GLYPHS = "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf";

/**
 * Fontstack for every symbol layer we add ourselves.
 *
 * Our layers are drawn over whichever style `resolveMapStyle` returns, so the
 * stack should exist on *both* glyph servers: GLYPHS above, for raster sources,
 * and OpenFreeMap, for the default vector style. Both serve "Noto Sans Bold".
 * On a style whose server lacks it (Carto, for one) the request 404s and
 * MapLibre draws the labels with a local font instead. Keep this next to
 * GLYPHS: changing one constrains the other.
 */
export const MAP_FONT: [string] = ["Noto Sans Bold"];

/** Placeholders that mark a URL as a raster tile template, not a style document. */
const TILE_TEMPLATE = /\{(z|quadkey|bbox-epsg-3857)\}/;

export const DEFAULT_RASTER_ATTRIBUTION = "© OpenStreetMap contributors";

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

/** MapLibre renders attribution as HTML; the setting is plain text. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);
}

/** The default basemap and its dark version. Both come from the same host. */
const POSITRON = "https://tiles.openfreemap.org/styles/positron";
const POSITRON_DARK = "https://tiles.openfreemap.org/styles/dark";

/** Whether the map itself is dark, which is not so for a basemap of the admin's. */
export function isDarkMap(settings: MapSettings, dark: boolean): boolean {
  return dark && settings.map_tile_url === POSITRON;
}

/** `dark` only changes the default basemap: one that an admin chose stays. */
export function resolveMapStyle(settings: MapSettings, dark = false): string | StyleSpecification {
  const url = isDarkMap(settings, dark) ? POSITRON_DARK : settings.map_tile_url;
  // Style URLs need not end in .json: OpenFreeMap's do not.
  if (/\.json($|\?)/i.test(url) || !TILE_TEMPLATE.test(url)) {
    return url;
  }
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      "raster-tiles": {
        type: "raster",
        tiles: [url],
        tileSize: 256,
        attribution: escapeHtml(settings.map_tile_attribution?.trim() || DEFAULT_RASTER_ATTRIBUTION),
      },
    },
    layers: [{ id: "raster-layer", type: "raster", source: "raster-tiles" }],
  };
}

/** Changes exactly when `resolveMapStyle` would return a different style. */
export function mapStyleKey(settings: MapSettings, dark = false): string {
  return JSON.stringify(resolveMapStyle(settings, dark));
}
