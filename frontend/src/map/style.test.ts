import { AttributionControl, type Map as MlMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import type { MapSettings } from "../types/api";
import { MAP_FONT, mapStyleKey, resolveMapStyle } from "./style";

const base: MapSettings = { map_tile_url: "", map_tile_attribution: null, default_map_center_lat: 52, default_map_center_lng: 4, default_map_zoom: 11, routes_enabled: false, weather_enabled: false };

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

/** The attribution a raster style declares, rendered by MapLibre's own control. */
function renderedAttribution(attribution: string | null): HTMLElement {
  const style = resolveMapStyle({ ...base, map_tile_url: RASTER, map_tile_attribution: attribution });
  if (typeof style === "string") throw new Error("expected a raster style");
  const source = style.sources["raster-tiles"];
  const map = {
    style: { stylesheet: style, tileManagers: { tiles: { used: true, getSource: () => source } } },
    on: () => {},
    _getUIString: (key: string) => key,
    getCanvasContainer: () => document.createElement("div"),
  } as unknown as MlMap;
  const el = new AttributionControl({}).onAdd(map);
  return el.querySelector<HTMLElement>(".maplibregl-ctrl-attrib-inner")!;
}

const RASTER = "https://tiles.example/{z}/{x}/{y}.png";

describe("the basemap in the dark scheme", () => {
  const style = (url: string, dark?: boolean) => resolveMapStyle({ ...base, map_tile_url: url }, dark);
  const positron = "https://tiles.openfreemap.org/styles/positron";

  it("swaps the default for its dark version", () => {
    expect(style(positron, true)).toBe("https://tiles.openfreemap.org/styles/dark");
    expect(style(positron)).toBe(positron);
    const settings = { ...base, map_tile_url: positron };
    expect(mapStyleKey(settings, true)).not.toBe(mapStyleKey(settings));
  });

  it.each(["https://tiles.openfreemap.org/styles/liberty", "https://tiles.example/style.json", RASTER])("leaves %s as the admin set it", (url) => {
    expect(style(url, true)).toEqual(style(url));
  });
});

describe("raster attribution", () => {
  it.each([null, "", "   "])("credits OpenStreetMap when the setting is %j", (value) => {
    expect(renderedAttribution(value).textContent).toBe("© OpenStreetMap contributors");
  });

  it("shows the configured text instead of the default", () => {
    expect(renderedAttribution("  © Example Maps ").textContent).toBe("© Example Maps");
  });

  it.each([
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    '<a href="javascript:alert(1)">Maps</a>',
    "Tom & Jerry's \"Maps\" &lt;b&gt;",
  ])("renders %s as plain text", (value) => {
    const inner = renderedAttribution(value);
    expect(inner.textContent).toBe(value);
    expect(inner.children).toHaveLength(0);
  });

  it("leaves vector styles unchanged", () => {
    const url = "https://tiles.openfreemap.org/styles/positron";
    expect(resolveMapStyle({ ...base, map_tile_url: url, map_tile_attribution: "© Example Maps" })).toBe(url);
  });
});

describe("mapStyleKey", () => {
  it("changes with the attribution of a raster basemap", () => {
    const raster = { ...base, map_tile_url: RASTER };
    expect(mapStyleKey({ ...raster, map_tile_attribution: "© A" })).not.toBe(mapStyleKey(raster));
  });

  it("ignores the attribution for a vector style, which does not use it", () => {
    const vector = { ...base, map_tile_url: "https://tiles.example/style.json" };
    expect(mapStyleKey({ ...vector, map_tile_attribution: "© A" })).toBe(mapStyleKey(vector));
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
