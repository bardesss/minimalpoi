// frontend/src/components/MapView.test.tsx
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import { createRef } from "react";
import type { Map as MlMap } from "maplibre-gl";
import MapView from "./MapView";
import { buildPoiMiniCard } from "./PoiMiniCard";
import type { Category, MapSettings, Poi } from "../types/api";
import { MapInsetsProvider, useMapInset } from "../map/useMapInsets";
import { palette } from "../theme";
import { writeSchemePref } from "../lib/schemePref";

// Mock the mini-card builder so we can count how often the (expensive) DOM
// build runs. Returns a real element so setDOMContent still receives a node,
// keeping the existing "opens a mini-card popup on marker hover" test valid.
vi.mock("./PoiMiniCard", () => ({
  buildPoiMiniCard: vi.fn(() => document.createElement("div")),
}));

// IMPORTANT: vi.mock is hoisted above all top-level code, so the factory may
// only reference variables created via vi.hoisted (also hoisted). Declaring the
// mock objects as plain consts here would throw "Cannot access before
// initialization" when the factory runs.
const { handlers, mapInstance, MapMock, state, GeolocateControlMock, PopupMock, MarkerMock, markerHandlers, markerInstances, geolocateHandlers } = vi.hoisted(() => {
  const handlers: Record<string, (e?: unknown) => void> = {};
  const geolocateHandlers: Record<string, (e: unknown) => void> = {};
  // Model MapLibre faithfully: the "pois" source does not exist until the
  // async "load" handler calls addSource, so getSource returns undefined
  // before load — this is what makes the load-time data race observable.
  const state = { sourceAdded: false };
  const mapInstance = {
    addControl: vi.fn(),
    on: vi.fn((evt: string, _layerOrFn: unknown, fn?: () => void) => {
      if (evt === "load") handlers.load = _layerOrFn as () => void;
      else handlers[`${evt}:${typeof _layerOrFn === "string" ? _layerOrFn : ""}`] = (fn ?? (_layerOrFn as () => void));
    }),
    addSource: vi.fn(() => { state.sourceAdded = true; }),
    addLayer: vi.fn(),
    getSource: vi.fn(() => (state.sourceAdded ? { setData: vi.fn(), getClusterExpansionZoom: vi.fn() } : undefined)),
    getLayer: vi.fn(() => true),
    setFilter: vi.fn(),
    setPaintProperty: vi.fn(),
    setStyle: vi.fn(),
    setData: vi.fn(),
    remove: vi.fn(),
    resize: vi.fn(),
    easeTo: vi.fn(),
    flyTo: vi.fn(),
    fitBounds: vi.fn(),
    getContainer: vi.fn(() => ({ clientWidth: 1000, clientHeight: 800 })),
    getPadding: vi.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
    setPadding: vi.fn(),
    isMoving: vi.fn(() => false),
    once: vi.fn(),
    off: vi.fn(),
  };
  // A regular function (not an arrow) so `new maplibregl.Map()` can construct
  // it — Vitest 4 invokes the mock implementation as a constructor, and arrow
  // functions have no [[Construct]]. Returning the object hands it back as the
  // instance.
  const MapMock = vi.fn(function () { return mapInstance; });
  // A regular function (not an arrow) so `new maplibregl.GeolocateControl()`
  // can construct it — see the MapMock comment above for why. Returns an
  // instance whose `on` captures handlers so tests can drive a "geolocate" fix.
  const GeolocateControlMock = vi.fn(function () {
    return {
      on: vi.fn((evt: string, fn: (e: unknown) => void) => { geolocateHandlers[evt] = fn; }),
    };
  });
  // Chainable Popup mock: MapView's init effect constructs `new
  // maplibregl.Popup(...)` synchronously, so this must exist even though the
  // existing tests never drive a hover event that would call its methods.
  // A regular function (not an arrow) so `new maplibregl.Popup()` can
  // construct it — see the MapMock comment above for why.
  const PopupMock = vi.fn(function () {
    const popup = {
      setLngLat: vi.fn(() => popup),
      setText: vi.fn(() => popup),
      setDOMContent: vi.fn(() => popup),
      addTo: vi.fn(() => popup),
      remove: vi.fn(() => popup),
    };
    return popup;
  });
  // Chainable Marker mock: captures per-instance `on` handlers (dragend) and
  // records every constructed marker so tests can assert construction count
  // and that a rerender reuses the same instance.
  // A regular function (not an arrow) so `new maplibregl.Marker()` can
  // construct it — see the MapMock comment above for why.
  const markerHandlers: Record<string, (e?: unknown) => void> = {};
  const markerInstances: unknown[] = [];
  const MarkerMock = vi.fn(function (this: unknown, _opts?: unknown) {
    const el = document.createElement("div");
    const marker = {
      setLngLat: vi.fn(() => marker),
      addTo: vi.fn(() => marker),
      remove: vi.fn(() => marker),
      on: vi.fn((evt: string, fn: (e?: unknown) => void) => { markerHandlers[evt] = fn; }),
      getLngLat: vi.fn(() => ({ lng: 4.9, lat: 52.37 })),
      getElement: vi.fn(() => el),
    };
    markerInstances.push(marker);
    return marker;
  });
  return { handlers, mapInstance, MapMock, state, GeolocateControlMock, PopupMock, MarkerMock, markerHandlers, markerInstances, geolocateHandlers };
});

// jsdom has no ResizeObserver; MapView installs one to call map.resize().
class FakeResizeObserver {
  observe() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", FakeResizeObserver);

vi.mock("maplibre-gl", () => ({
  Map: MapMock,
  NavigationControl: vi.fn(),
  GeolocateControl: GeolocateControlMock,
  Popup: PopupMock,
  Marker: MarkerMock,
}));

const settings: MapSettings = { map_tile_url: "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json", map_tile_attribution: null, default_map_center_lat: 52.3676, default_map_center_lng: 4.9041, default_map_zoom: 11, routes_enabled: false, weather_enabled: false };
const categories: Category[] = [{ id: 1, name: "R", color: "#E1574C", icon: null, created_by: 1 }];
const pois: Poi[] = [{ id: 1, name: "A", address: null, city: null, country_code: null, lat: 52.37, lng: 4.9, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null, source_url: null, created_by: 1, created_at: "", updated_at: "", avg_rating: null, rating_count: 0 }];

beforeEach(() => {
  MapMock.mockClear();
  GeolocateControlMock.mockClear();
  PopupMock.mockClear();
  MarkerMock.mockClear();
  markerInstances.length = 0;
  state.sourceAdded = false;
  Object.values(mapInstance).forEach((m) => typeof m === "function" && (m as ReturnType<typeof vi.fn>).mockClear?.());
  for (const k of Object.keys(geolocateHandlers)) delete geolocateHandlers[k];
  for (const k of Object.keys(markerHandlers)) delete markerHandlers[k];
});

describe("MapView", () => {
  it("constructs the map with the resolved style + center/zoom and adds layers on load", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    expect(MapMock).toHaveBeenCalledTimes(1);
    const args = (MapMock.mock.calls[0] as unknown[])[0] as { style: unknown; center: number[]; zoom: number };
    expect(args.style).toBe(settings.map_tile_url);
    expect(args.center).toEqual([4.9041, 52.3676]);
    expect(args.zoom).toBe(11);
    handlers.load();
    expect(mapInstance.addSource).toHaveBeenCalledWith("pois", expect.objectContaining({ type: "geojson", cluster: true, clusterMaxZoom: 13, clusterRadius: 50 }));
    const layerIds = mapInstance.addLayer.mock.calls.map((c) => (c[0] as { id: string }).id);
    expect(layerIds).toEqual(["clusters", "cluster-count", "poi-visited", "unclustered", "poi-hover", "poi-selected"]);
  });

  it("seeds the source with the latest pois when data arrives before the map finishes loading", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const props = { categories, settings, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    // Mount while the POI query is still loading (empty list).
    const { rerender } = render(<MapView pois={[]} {...props} />);
    // Query resolves BEFORE MapLibre fires "load": the data-sync effect runs,
    // but the source does not exist yet, so its setData is a no-op.
    rerender(<MapView pois={pois} {...props} />);
    // Now the map finishes loading and creates the source.
    handlers.load();
    const sourceCall = (mapInstance.addSource.mock.calls as unknown[][]).find((c) => c[0] === "pois");
    const data = (sourceCall![1] as { data: { features: unknown[] } }).data;
    expect(data.features).toHaveLength(1);
  });

  it("adds a tracking GeolocateControl next to the navigation control", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    expect(GeolocateControlMock).toHaveBeenCalledWith(expect.objectContaining({ trackUserLocation: true }));
    // Navigation + Geolocate = two controls added.
    expect(mapInstance.addControl).toHaveBeenCalledTimes(2);
  });

  it("reports the user's location up via onUserLocate when the control gets a fix", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const onUserLocate = vi.fn();
    render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} onUserLocate={onUserLocate} />);
    geolocateHandlers.geolocate({ coords: { longitude: 4.9, latitude: 52.37 } });
    expect(onUserLocate).toHaveBeenCalledWith({ lng: 4.9, lat: 52.37 });
  });

  it("opens a mini-card popup on marker hover", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    handlers.load();
    const move = handlers["mousemove:unclustered"];
    expect(move).toBeTypeOf("function");
    move?.({ features: [{ properties: { id: 1 } }] } as never);
    const popup = PopupMock.mock.results[0].value;
    expect(popup.setDOMContent).toHaveBeenCalled();
    expect(popup.addTo).toHaveBeenCalled();
    // A preview must not pull keyboard focus out of whatever the user is in.
    expect(PopupMock).toHaveBeenCalledWith(expect.objectContaining({ focusAfterOpen: false }));
  });

  it("rebuilds the hover mini-card only when the hovered marker changes", () => {
    const poiB: Poi = { ...pois[0], id: 2, name: "B", lat: 52.38, lng: 4.91 };
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    render(<MapView pois={[pois[0], poiB]} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    handlers.load();
    const move = handlers["mousemove:unclustered"];
    expect(move).toBeTypeOf("function");
    vi.mocked(buildPoiMiniCard).mockClear();

    move?.({ features: [{ properties: { id: 1 } }] } as never);
    move?.({ features: [{ properties: { id: 1 } }] } as never); // same marker — no rebuild
    expect(buildPoiMiniCard).toHaveBeenCalledTimes(1);

    move?.({ features: [{ properties: { id: 2 } }] } as never); // different marker — rebuild
    expect(buildPoiMiniCard).toHaveBeenCalledTimes(2);
  });

  it("selects the poi when a marker is clicked", () => {
    const onSelect = vi.fn();
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={onSelect} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    handlers.load();
    handlers["click:unclustered"]?.({ features: [{ properties: { id: 1 } }] } as never);
    expect(onSelect).toHaveBeenCalledWith(1);
    // The first-constructed Popup is the hoverPopup; clicking a marker must
    // dismiss any transient hover popup left open from a preceding hover.
    expect(PopupMock.mock.results[0].value.remove).toHaveBeenCalled();
  });

  it("does not select a poi when a marker is clicked while placing a pin (addMode)", () => {
    const onSelect = vi.fn();
    const onMapClick = vi.fn();
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const { rerender } = render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={onSelect} onMapClick={onMapClick} addMode={true} visitedPoiIds={new Set()} mapRef={mapRef} />);
    handlers.load();
    handlers["click:unclustered"]?.({ features: [{ properties: { id: 1 } }] } as never);
    handlers["click:"]?.({ lngLat: { lng: 4.9, lat: 52.37 } } as never);
    expect(onSelect).not.toHaveBeenCalled();
    // The general map click still places the pin.
    expect(onMapClick).toHaveBeenCalledWith(4.9, 52.37);
    // Leaving pick mode restores marker selection.
    rerender(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={onSelect} onMapClick={onMapClick} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />);
    handlers["click:unclustered"]?.({ features: [{ properties: { id: 1 } }] } as never);
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("pads the camera by the insets registered in the provider", async () => {
    function Sheet() { useMapInset("sheet", { bottom: 400 }); return null; }
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    // The sheet renders AFTER the map, as in the mobile layout.
    render(
      <MapInsetsProvider>
        <MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} />
        <Sheet />
      </MapInsetsProvider>,
    );
    await act(async () => {});
    expect(mapInstance.setPadding).toHaveBeenCalledWith({ top: 0, right: 0, bottom: 400, left: 0 });
    expect(mapInstance.easeTo).not.toHaveBeenCalled();
  });

  it("recolours the pins when categories change, but not on first mount", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const props = { pois, settings, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    const { rerender } = render(<MapView categories={categories} {...props} />);
    handlers.load();
    expect(mapInstance.setPaintProperty).not.toHaveBeenCalled();
    rerender(<MapView categories={[{ ...categories[0], color: "#00ff00" }]} {...props} />);
    const ids = mapInstance.setPaintProperty.mock.calls.map((c) => c[0]);
    expect(ids).toEqual(["unclustered", "poi-selected"]);
    for (const c of mapInstance.setPaintProperty.mock.calls) expect(JSON.stringify(c[2])).toContain("#00ff00");
  });

  it("swaps the style when the tile URL changes and re-adds the layers on style.load", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const props = { pois, categories, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    const { rerender } = render(<MapView settings={settings} {...props} />);
    handlers.load();
    expect(mapInstance.setStyle).not.toHaveBeenCalled();
    mapInstance.addLayer.mockClear();
    mapInstance.addSource.mockClear();
    state.sourceAdded = false; // setStyle drops our source
    mapInstance.once.mockClear();
    rerender(<MapView settings={{ ...settings, map_tile_url: "https://tiles.example/{z}/{x}/{y}.png" }} {...props} />);
    expect(mapInstance.setStyle).toHaveBeenCalledTimes(1);
    expect(mapInstance.once).toHaveBeenCalledWith("style.load", expect.any(Function));
    (mapInstance.once.mock.calls[0][1] as () => void)();
    expect(mapInstance.addSource).toHaveBeenCalledWith("pois", expect.anything());
    expect(mapInstance.addLayer.mock.calls.map((c) => (c[0] as { id: string }).id)).toContain("unclustered");
  });

  it("swaps the default basemap with the scheme, and no other basemap", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const props = { pois, categories, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    const light = { ...settings, map_tile_url: "https://tiles.openfreemap.org/styles/positron" };
    const { rerender } = render(<MapView settings={light} {...props} />);
    handlers.load();
    mapInstance.setStyle.mockClear();
    mapInstance.once.mockClear();
    act(() => writeSchemePref("dark"));
    expect(mapInstance.setStyle.mock.calls).toEqual([["https://tiles.openfreemap.org/styles/dark", { diff: false }]]);
    state.sourceAdded = false; // setStyle drops our source
    mapInstance.addSource.mockClear();
    (mapInstance.once.mock.calls[0][1] as () => void)();
    expect(mapInstance.addSource).toHaveBeenCalledWith("pois", expect.anything());
    rerender(<MapView settings={{ ...settings, map_tile_url: "https://tiles.example/style.json" }} {...props} />);
    mapInstance.setStyle.mockClear();
    act(() => writeSchemePref("light"));
    expect(mapInstance.setStyle).not.toHaveBeenCalled();
    act(() => writeSchemePref("system"));
  });

  it("draws the hover ring and the draft pin light on the dark basemap only", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const props = { pois, categories, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef, draftPin: { lng: 4.9, lat: 52.37 } };
    const ring = () => {
      const layers = mapInstance.addLayer.mock.calls.map((c) => c[0] as { id: string; paint: Record<string, unknown> });
      return layers.filter((l) => l.id === "poi-hover").slice(-1)[0].paint["circle-stroke-color"];
    };
    const pin = () => (MarkerMock.mock.lastCall as unknown as [{ color: string }])[0].color;
    const swapped = () => { state.sourceAdded = false; (mapInstance.once.mock.lastCall![1] as () => void)(); };
    const { unmount } = render(<MapView settings={{ ...settings, map_tile_url: "https://tiles.openfreemap.org/styles/positron" }} {...props} />);
    handlers.load();
    expect([ring(), pin()]).toEqual([palette.light.ink, palette.light.ink]);
    act(() => writeSchemePref("dark"));
    swapped();
    expect([ring(), pin()]).toEqual([palette.dark.ink, palette.dark.inkMuted]);
    expect((markerInstances[0] as { remove: unknown }).remove).toHaveBeenCalled();
    unmount();
    state.sourceAdded = false;
    render(<MapView settings={{ ...settings, map_tile_url: "https://tiles.example/style.json" }} {...props} />);
    handlers.load();
    expect([ring(), pin()]).toEqual([palette.light.ink, palette.light.ink]);
    act(() => writeSchemePref("system"));
  });

  it("swaps the style when only the raster attribution changes", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const raster = { ...settings, map_tile_url: "https://tiles.example/{z}/{x}/{y}.png" };
    const props = { pois, categories, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    const { rerender } = render(<MapView settings={raster} {...props} />);
    handlers.load();
    mapInstance.setStyle.mockClear();
    rerender(<MapView settings={{ ...raster, map_tile_attribution: "© Example Maps" }} {...props} />);
    expect(mapInstance.setStyle).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mapInstance.setStyle.mock.calls[0])).toContain("© Example Maps");
  });

  it("adds a hover layer and filters it to highlightId", () => {
    const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
    const { rerender } = render(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} highlightId={null} />);
    handlers.load();
    expect(mapInstance.addLayer).toHaveBeenCalledWith(expect.objectContaining({ id: "poi-hover" }));
    rerender(<MapView pois={pois} categories={categories} settings={settings} selectedId={null} onSelect={() => {}} onMapClick={() => {}} addMode={false} visitedPoiIds={new Set()} mapRef={mapRef} highlightId={1} />);
    expect(mapInstance.setFilter).toHaveBeenCalledWith("poi-hover", ["==", ["get", "id"], 1]);
  });

  describe("draft pin", () => {
    function baseProps(mapRef: { current: MlMap | null }) {
      return { pois, categories, settings, selectedId: null, onSelect: () => {}, onMapClick: () => {}, addMode: false, visitedPoiIds: new Set<number>(), mapRef };
    }

    it("constructs a draggable marker and adds it to the map", () => {
      const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
      render(<MapView {...baseProps(mapRef)} draftPin={{ lng: 4.9, lat: 52.37 }} />);
      expect(MarkerMock).toHaveBeenCalledTimes(1);
      expect(MarkerMock).toHaveBeenCalledWith(expect.objectContaining({ draggable: true, color: palette.light.ink }));
      const marker = markerInstances[0] as { setLngLat: ReturnType<typeof vi.fn>; addTo: ReturnType<typeof vi.fn>; getElement: () => HTMLElement };
      expect(marker.setLngLat).toHaveBeenCalledWith([4.9, 52.37]);
      expect(marker.addTo).toHaveBeenCalledWith(mapInstance);
      const el = marker.getElement();
      expect(el.getAttribute("aria-label")).toBe("Place location (drag to move)");
    });

    it("moves the same marker on a coordinate change instead of constructing a new one", () => {
      const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
      const { rerender } = render(<MapView {...baseProps(mapRef)} draftPin={{ lng: 4.9, lat: 52.37 }} />);
      expect(MarkerMock).toHaveBeenCalledTimes(1);
      rerender(<MapView {...baseProps(mapRef)} draftPin={{ lng: 5.0, lat: 52.4 }} />);
      expect(MarkerMock).toHaveBeenCalledTimes(1);
      const marker = markerInstances[0] as { setLngLat: ReturnType<typeof vi.fn> };
      expect(marker.setLngLat).toHaveBeenLastCalledWith([5.0, 52.4]);
    });

    it("removes the marker when draftPin becomes null", () => {
      const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
      const { rerender } = render(<MapView {...baseProps(mapRef)} draftPin={{ lng: 4.9, lat: 52.37 }} />);
      const marker = markerInstances[0] as { remove: ReturnType<typeof vi.fn> };
      rerender(<MapView {...baseProps(mapRef)} draftPin={null} />);
      expect(marker.remove).toHaveBeenCalled();
    });

    it("reports the dragged-to coordinates via onDraftPinMove", () => {
      const mapRef = createRef<MlMap | null>() as { current: MlMap | null };
      const onDraftPinMove = vi.fn();
      render(<MapView {...baseProps(mapRef)} draftPin={{ lng: 4.9, lat: 52.37 }} onDraftPinMove={onDraftPinMove} />);
      markerHandlers.dragend?.();
      expect(onDraftPinMove).toHaveBeenCalledWith({ lng: 4.9, lat: 52.37 });
    });
  });
});
