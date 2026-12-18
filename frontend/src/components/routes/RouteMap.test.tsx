import { act, render } from "@testing-library/react";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapSettings, RouteNode } from "../../types/api";
import { ROUTE_PASSED_COLOR, routeDayColors, theme } from "../../theme";
import RouteMap from "./RouteMap";

type Points = GeoJSON.FeatureCollection;
type Layer = { id: string; type: string; source: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
/** What one pin image paints, in paint order. Stands in for the pixels jsdom cannot make. */
type Op = { op: "fill" | "stroke" | "text"; color: string; alpha: number; text?: string };

// Enough of the map to record what RouteMap hands to MapLibre.
const { state, FakeMap, FakePopup } = vi.hoisted(() => {
  const state = {
    layers: [] as unknown[], images: new Map<string, unknown>(), data: {} as Record<string, unknown>,
    load: () => {},
    // Fires every pending once("style.load") handler, as MapLibre does.
    styleLoad: () => { for (const fn of state.onStyleLoad.splice(0)) fn(); },
    onStyleLoad: [] as (() => void)[],
    style: null as unknown,
    fits: [] as unknown[],
    click: {} as Record<string, (e: unknown) => void>,
    popupAt: null as unknown,
    popups: [] as { closeOnClick?: boolean; focusAfterOpen?: boolean }[],
    // Set when point data names an image that is not registered yet: MapLibre
    // would draw nothing for that pin.
    missing: [] as string[],
  };
  const setData = (id: string, data: { features?: { properties: { pin?: string } }[] }) => {
    state.data[id] = data;
    for (const f of data.features ?? []) {
      if (f.properties.pin && !state.images.has(f.properties.pin)) state.missing.push(f.properties.pin);
    }
  };
  class FakeMap {
    on(event: string, a: unknown, b?: unknown) {
      if (event === "load") state.load = a as () => void;
      if (event === "click") state.click[a as string] = b as (e: unknown) => void;
    }
    addControl() {}
    addSource(id: string, s: { data: never }) {
      if (state.data[id]) throw new Error(`Source "${id}" already exists.`);
      setData(id, s.data);
    }
    getSource(id: string) { return state.data[id] ? { setData: (d: never) => setData(id, d) } : undefined; }
    addLayer(l: unknown) { state.layers.push(l); }
    getLayer(id: string) { return (state.layers as { id: string }[]).find((l) => l.id === id); }
    addImage(id: string, img: unknown) {
      if (state.images.has(id)) throw new Error(`image ${id} added twice`);
      state.images.set(id, img);
    }
    hasImage(id: string) { return state.images.has(id); }
    // Like MapLibre, a new style drops our sources, layers and images.
    setStyle(style: unknown) { state.style = style; state.layers = []; state.data = {}; state.images.clear(); }
    once(_event: string, fn: () => void) { state.onStyleLoad.push(fn); }
    setPaintProperty() {}
    setFilter() {}
    getCanvas() { return { style: {} }; }
    getZoom() { return 11; }
    easeTo() {}
    fitBounds(bounds: unknown) { state.fits.push(bounds); }
    resize() {}
    remove() {}
  }
  class FakePopup {
    constructor(options: never) { state.popups.push(options); }
    setLngLat(at: unknown) { state.popupAt = at; return this; }
    setDOMContent() { return this; }
    addTo() { return this; }
    on() {}
    remove() {}
  }
  return { state, FakeMap, FakePopup };
});
vi.mock("maplibre-gl", () => ({
  Map: FakeMap,
  NavigationControl: class {},
  GeolocateControl: class {},
  Popup: FakePopup,
}));

const settings: MapSettings = { map_tile_url: "https://tiles.example/style", map_tile_attribution: "", default_map_center_lat: 52, default_map_center_lng: 5, default_map_zoom: 11, routes_enabled: true, weather_enabled: false };
const node = (id: number, kind: "stay" | "stop", role: "start" | "end" | null = null) =>
  ({ id, kind, role, name: `Node ${id}`, lat: 52 + id / 1000, lng: 5, poi_id: null }) as RouteNode;
const nodes = [node(1, "stop", "start"), node(2, "stop"), node(3, "stay"), node(4, "stop"), node(5, "stay", "end")];
const days = new Map([[1, 0], [2, 0], [3, 1], [4, 1], [5, 2]]);

const ui = (passed: number[] = [], mapSettings = settings, highlight: number | null = null) => (
  <RouteMap nodes={nodes} legs={[]} pois={[]} categories={[]} settings={mapSettings} canAdd={false}
    onAddNode={() => {}} passedNodeIds={new Set(passed)} highlightNodeId={highlight} poiById={{}}
    onOpenPoi={() => {}} dayIndexByNode={days} />
);
function mount(passed: number[] = []) {
  const view = render(ui(passed));
  act(() => state.load());
  return view;
}
const pinOps = (id: number) => {
  const f = (state.data["route-points"] as Points).features.find((x) => x.properties!.id === id)!;
  return state.images.get(f.properties!.pin as string) as Op[];
};
const labelOf = (id: number) => pinOps(id).filter((o) => o.op === "text").map((o) => o.text);
const pinLayers = () => (state.layers as Layer[]).filter((l) => l.source === "route-points" && l.id !== "route-point-highlight");

beforeEach(() => {
  state.layers = [];
  state.images.clear();
  state.data = {};
  state.missing = [];
  state.onStyleLoad = [];
  state.style = null;
  state.fits = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => {
    const ops: Op[] = [];
    const ctx = {
      globalAlpha: 1, fillStyle: "", strokeStyle: "",
      scale() {}, beginPath() {}, arc() {},
      fill() { ops.push({ op: "fill", color: ctx.fillStyle, alpha: ctx.globalAlpha }); },
      stroke() { ops.push({ op: "stroke", color: ctx.strokeStyle, alpha: ctx.globalAlpha }); },
      fillText(text: string) { ops.push({ op: "text", color: ctx.fillStyle, alpha: ctx.globalAlpha, text }); },
      getImageData: () => ops,
    };
    return ctx;
  }) as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("RouteMap pins", () => {
  it("draws every pin and its label as one image, later stops on top", () => {
    mount();
    // MapLibre paints all icons of a layer before any of its text, so a pin can
    // only cover the number below it when no layer draws pin labels as text.
    const layers = pinLayers();
    expect(layers.map((l) => l.type)).toEqual(["symbol"]);
    expect(layers[0].layout).toMatchObject({
      "icon-image": ["get", "pin"],
      "icon-allow-overlap": true,
      "symbol-sort-key": ["get", "order"],
    });
    expect(layers[0].layout).not.toHaveProperty("text-field");
    expect(nodes.map((n) => labelOf(n.id))).toEqual([["▶"], ["1"], ["2"], ["3"], ["■"]]);
  });

  it("passes MapLibre's own layer validation", () => {
    mount();
    const errors = validateStyleMin({
      version: 8,
      sources: { "route-points": { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
      layers: pinLayers() as never,
    });
    expect(errors).toEqual([]);
  });

  it("fills stays, leaves stops hollow and colours both by day", () => {
    mount();
    expect(pinOps(3).slice(-3)).toEqual([
      { op: "fill", color: routeDayColors[1], alpha: 1 },
      { op: "stroke", color: routeDayColors[1], alpha: 1 },
      { op: "text", color: theme.color.surface0, alpha: 1, text: "2" },
    ]);
    expect(pinOps(4).slice(-3)).toEqual([
      { op: "fill", color: theme.color.surface0, alpha: 1 },
      { op: "stroke", color: routeDayColors[1], alpha: 1 },
      { op: "text", color: routeDayColors[1], alpha: 1, text: "3" },
    ]);
  });

  it("keeps the start glyph readable on a hollow pin", () => {
    mount();
    expect(pinOps(1).slice(-1)[0]).toMatchObject({ text: "▶", color: routeDayColors[0] });
  });

  it("dims a passed pin without letting the pin below show through", () => {
    mount([2]);
    const ops = pinOps(2);
    expect(ops[0]).toEqual({ op: "fill", color: theme.color.surface0, alpha: 1 });
    expect(ops[1]).toMatchObject({ op: "fill", color: ROUTE_PASSED_COLOR });
    expect(ops[1].alpha).toBeLessThan(1);
    expect(labelOf(2)).toEqual(["1"]);
  });

  it("registers new pin images before redrawing the points", () => {
    const view = mount();
    view.rerender(ui([1, 2, 3]));
    expect(pinOps(3)).toContainEqual(expect.objectContaining({ op: "fill", color: ROUTE_PASSED_COLOR }));
    expect(state.missing).toEqual([]);
  });

  it("draws the pins again after a basemap change", () => {
    const view = mount();
    view.rerender(ui([], { ...settings, map_tile_url: "https://tiles.example/other" }));
    act(() => state.styleLoad());
    expect(nodes.map((n) => labelOf(n.id))).toEqual([["▶"], ["1"], ["2"], ["3"], ["■"]]);
    expect(state.missing).toEqual([]);
  });

  it("opens the pin drawn on top when MapLibre lists a lower one first", () => {
    mount();
    // Happens when the two pins sit in different tiles.
    const features = [2, 3].map((order) => ({ properties: { id: nodes[order].id, order } }));
    act(() => state.click["route-points"]({ features }));
    expect(state.popupAt).toEqual([nodes[3].lng, nodes[3].lat]);
  });
});

it("leaves keyboard focus where it is when a preview popup opens", () => {
  state.popups = [];
  mount().rerender(ui([], settings, 2));
  // closeOnClick: false marks the previews shown while hovering or focusing a row.
  const previews = state.popups.filter((p) => p.closeOnClick === false);
  expect(previews).toHaveLength(2);
  expect(previews.every((p) => p.focusAfterOpen === false)).toBe(true);

  // A card opened by clicking a pin does take focus, so its buttons are next.
  state.popups = [];
  act(() => state.click["route-points"]({ features: [{ properties: { id: nodes[2].id, order: 2 } }] }));
  expect(state.popups).toHaveLength(1);
  expect(state.popups[0].focusAfterOpen).not.toBe(false);
});

it("frames a day chosen before the map has loaded", () => {
  render(
    <RouteMap nodes={nodes} legs={[]} pois={[]} categories={[]} settings={settings} canAdd={false}
      onAddNode={() => {}} passedNodeIds={new Set()} highlightNodeId={null} poiById={{}}
      onOpenPoi={() => {}} dayIndexByNode={days} focusNodes={[nodes[1], nodes[2]]} />,
  );
  act(() => state.load());
  expect(state.fits).toEqual([[[5, 52.002], [5, 52.003]]]);
});

describe("RouteMap basemap changes around the first load", () => {
  const withUrl = (name: string) => ui([], { ...settings, map_tile_url: `https://tiles.example/${name}` });
  const routeBounds = [[[5, 52.001], [5, 52.005]]];
  const expectRouteDrawnOnce = () => {
    const ids = (state.layers as Layer[]).map((l) => l.id);
    expect(ids).toContain("route-point-highlight");
    expect(new Set(ids).size).toBe(ids.length);
    expect(nodes.map((n) => labelOf(n.id))).toEqual([["▶"], ["1"], ["2"], ["3"], ["■"]]);
    expect(state.missing).toEqual([]);
  };

  it.each([[["a"]], [["a", "b"]]])("adds the route once and frames it when changed to %j before load", (names) => {
    const view = render(ui());
    for (const name of names) view.rerender(withUrl(name));
    act(() => state.styleLoad());
    act(() => state.load());
    expect(state.style).toBe(`https://tiles.example/${names[names.length - 1]}`);
    expectRouteDrawnOnce();
    expect(state.fits).toEqual(routeBounds);
  });

  it("adds the route once when the basemap changes twice in a row after load", () => {
    const view = mount();
    view.rerender(withUrl("a"));
    view.rerender(withUrl("b"));
    act(() => state.styleLoad());
    expect(state.style).toBe("https://tiles.example/b");
    expectRouteDrawnOnce();
    expect(state.fits).toEqual(routeBounds);
  });
});
