import { act, render } from "@testing-library/react";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapSettings, RouteNode } from "../../types/api";
import { PLATE_LOOK, palette } from "../../theme";
import type { StopState } from "../../lib/stopState";
import { Map as MlMap } from "maplibre-gl";
import RouteMap from "./RouteMap";

type Points = GeoJSON.FeatureCollection;
type Layer = { id: string; type: string; source: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
/** What one pin image paints, in paint order. Stands in for the pixels jsdom cannot make. */
type Op = { op: "rect" | "clear" | "text"; color?: string; at?: number[]; text?: string };

// Enough of the map to record what RouteMap hands to MapLibre.
const { state, FakeMap, FakePopup } = vi.hoisted(() => {
  const state = {
    layers: [] as unknown[], images: new Map<string, unknown>(), data: {} as Record<string, unknown>,
    load: () => {},
    // Fires every pending once("style.load") handler, as MapLibre does.
    styleLoad: () => { for (const fn of state.onStyleLoad.splice(0)) fn(); },
    onStyleLoad: [] as (() => void)[],
    style: null as unknown,
    repaints: 0, fits: [] as unknown[],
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
    triggerRepaint() { state.repaints++; }
    updateImage(id: string, img: unknown) {
      if (!state.images.has(id)) throw new Error(`image ${id} does not exist`);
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

const states = new Map<number, StopState>([[1, "done"], [2, "done"], [3, "now"], [4, "ahead"], [5, "unavailable"]]);
const ui = (passed: number[] = [], mapSettings = settings, highlight: number | null = null, over: Partial<React.ComponentProps<typeof RouteMap>> = {}) => (
  <RouteMap nodes={nodes} legs={[]} pois={[]} categories={[]} settings={mapSettings} canAdd={false}
    onAddNode={() => {}} passedNodeIds={new Set(passed)} highlightNodeId={highlight} poiById={{}}
    onOpenPoi={() => {}} dayIndexByNode={days} states={states} {...over} />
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
      fillStyle: "",
      scale() {},
      fillRect(...at: number[]) { ops.push({ op: "rect", color: ctx.fillStyle, at }); },
      clearRect(...at: number[]) { ops.push({ op: "clear", at }); },
      fillText(text: string) { ops.push({ op: "text", color: ctx.fillStyle, text }); },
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

  it("draws each plate in its state, with the number in the colour that reads on it", () => {
    mount();
    for (const [id, state] of states) {
      const look = PLATE_LOOK[state];
      const ops = pinOps(id);
      expect(ops.map((o) => [o.op, o.color])).toEqual([["rect", palette.light.surface0], ["rect", palette.light[look.edge]], ["rect", palette.light[look.fill]], ["text", palette.light[look.text]]]);
    }
  });

  it("puts a light edge around the ink one, so a plate shows on a dark basemap", () => {
    mount();
    const [halo, edge] = pinOps(4);
    expect(halo.color).toBe("#FFFFFF");
    expect(edge.color).toBe(palette.light.ink);
    expect(halo.at![2]).toBeGreaterThan(edge.at![2]);
  });

  it("gives a stay a heavier bottom edge than a stop", () => {
    mount();
    const fillHeight = (id: number) => pinOps(id)[2].at![3];
    expect(fillHeight(3)).toBeLessThan(fillHeight(4));
  });

  it("treats a stop without a known state as ahead", () => {
    render(ui([], settings, null, { states: new Map() }));
    act(() => state.load());
    expect(pinOps(3)[2].color).toBe(palette.light.surface0);
  });

  it("registers new pin images before redrawing the points", () => {
    const view = mount();
    view.rerender(ui([], settings, null, { states: new Map([[3, "done"]]) }));
    expect(pinOps(3)[2].color).toBe(palette.light.live);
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

describe("RouteMap route line", () => {
  const layer = (id: string) => (state.layers as Layer[]).find((l) => l.id === id)!;

  it("has a white casing under it, for dark basemaps", () => {
    mount();
    const ids = (state.layers as Layer[]).map((l) => l.id);
    expect(ids.indexOf("route-line-casing")).toBe(ids.indexOf("route-line") - 1);
    expect(layer("route-line-casing").paint!["line-color"]).toBe(palette.light.surface0);
    expect(layer("route-line-casing").paint!["line-width"]).toBeGreaterThan(layer("route-line").paint!["line-width"] as number);
  });

  it("turns green where it has been travelled", () => {
    mount();
    expect((layer("route-line").paint!["line-color"] as unknown[]).slice(0, 3)).toEqual(["case", ["get", "passed"], palette.light.live]);
  });

  it("frames the hovered stop with a light edge around the ink", () => {
    mount();
    const highlight = layer("route-point-highlight");
    expect(highlight.type).toBe("symbol");
    const ops = state.images.get(highlight.layout!["icon-image"] as string) as Op[];
    expect(ops.map((o) => [o.op, o.color])).toEqual([["rect", palette.light.surface0], ["rect", palette.light.ink], ["clear", undefined]]);
  });
});

describe("choosing a day", () => {
  const day = [nodes[1], nodes[2]];
  const chosen = (focusTick: number, over: Partial<React.ComponentProps<typeof RouteMap>> = {}) => ui([], settings, null, { focusNodes: day, focusTick, ...over });

  it("frames the day again when it is clicked again", () => {
    const view = render(chosen(1));
    act(() => state.load());
    expect(state.fits).toHaveLength(1);
    view.rerender(chosen(2));
    expect(state.fits).toEqual([[[5, 52.002], [5, 52.003]], [[5, 52.002], [5, 52.003]]]);
  });

  it("frames a day clicked while the basemap is changing", () => {
    const view = render(chosen(1));
    act(() => state.load());
    const dark = { ...settings, map_tile_url: "https://tiles.example/dark" };
    view.rerender(ui([], dark, null, { focusNodes: day, focusTick: 1 }));
    view.rerender(ui([], dark, null, { focusNodes: day, focusTick: 2 }));
    expect(state.fits).toHaveLength(1);
    act(() => state.onStyleLoad.forEach((fn) => fn()));
    expect(state.fits).toHaveLength(2);
  });

  it("leaves the camera alone when only the data is refreshed", () => {
    const view = render(chosen(1));
    act(() => state.load());
    view.rerender(chosen(1, { focusNodes: [...day], nodes: [...nodes] }));
    expect(state.fits).toHaveLength(1);
  });
});

describe("the plates' web font", () => {
  let loaded = () => {};
  beforeEach(() => {
    Object.defineProperty(document, "fonts", { configurable: true, value: { load: () => new Promise<void>((resolve) => { loaded = resolve; }) } });
  });
  afterEach(() => { delete (document as unknown as { fonts?: unknown }).fonts; });

  it("redraws the plates once it has loaded", async () => {
    mount();
    const before = pinOps(3);
    await act(async () => loaded());
    expect(pinOps(3)).not.toBe(before);
    expect(state.repaints).toBe(1); // an idle map does not draw a new image by itself
    expect(pinOps(3)).toEqual(before);
  });

  // A map without its style yet has no images, and throws when asked for one.
  it("leaves a map that is still loading alone", async () => {
    const hasImage = vi.spyOn(MlMap.prototype, "hasImage");
    render(ui());
    await act(async () => loaded());
    expect(hasImage).not.toHaveBeenCalled();
    hasImage.mockRestore();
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
      onOpenPoi={() => {}} dayIndexByNode={days} states={states} focusNodes={[nodes[1], nodes[2]]} />,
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
