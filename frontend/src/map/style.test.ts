import { describe, expect, it } from "vitest";
import type { MapSettings } from "../types/api";
import { MAP_FONT, resolveMapStyle } from "./style";

const base: MapSettings = { map_tile_url: "", default_map_center_lat: 52, default_map_center_lng: 4, default_map_zoom: 11, routes_enabled: false, weather_enabled: false };

describe("resolveMapStyle", () => {
  it("passes a style.json URL straight through", () => {
    const url = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";
    expect(resolveMapStyle({ ...base, map_tile_url: url })).toBe(url);
  });
  it("passes a style URL without a .json suffix straight through", () => {
    const url = "https://tiles.openfreemap.org/styles/positron";
    expect(resolveMapStyle({ ...base, map_tile_url: url })).toBe(url);
  });
  it.each(["https://tiles.example/{quadkey}.png", "https://wms.example/?bbox={bbox-epsg-3857}"])(
    "builds a raster style for %s",
    (tpl) => {
      expect(resolveMapStyle({ ...base, map_tile_url: tpl })).toMatchObject({
        sources: { "raster-tiles": { type: "raster", tiles: [tpl] } },
      });
    },
  );
  it("builds a raster style for a {z}/{x}/{y} template", () => {
    const tpl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const style = resolveMapStyle({ ...base, map_tile_url: tpl });
    expect(typeof style).toBe("object");
    const s = style as Exclude<typeof style, string>;
    expect(s.sources["raster-tiles"]).toMatchObject({ type: "raster", tiles: [tpl], tileSize: 256 });
    expect(s.layers[0]).toMatchObject({ id: "raster-layer", type: "raster", source: "raster-tiles" });
    expect(typeof s.glyphs).toBe("string");
  });
});

describe("MAP_FONT", () => {
  // Stacks served by both the raster path's glyph server and OpenFreeMap, the
  // default style. Any other stack 404s on at least one of them.
  const SERVED_BY_BOTH_GLYPH_HOSTS = ["Noto Sans Regular", "Noto Sans Bold"];

  it("uses a fontstack both glyph servers actually serve", () => {
    expect(SERVED_BY_BOTH_GLYPH_HOSTS).toContain(MAP_FONT[0]);
  });
});
