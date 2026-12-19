import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Map as MlMap } from "maplibre-gl";
import { writeSchemePref } from "../../lib/schemePref";
import type { MapSettings } from "../../types/api";
import RouteMap from "./RouteMap";

const { handlers, map } = vi.hoisted(() => {
  const handlers: Record<string, () => void> = {};
  const map = {
    addControl: vi.fn(),
    on: vi.fn((evt: string, fn: unknown) => { if (typeof fn === "function") handlers[evt] = fn as () => void; }),
    once: vi.fn((evt: string, fn: () => void) => { handlers[evt] = fn; }),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    addImage: vi.fn(),
    hasImage: vi.fn(() => false),
    getSource: vi.fn(),
    getLayer: vi.fn(),
    setStyle: vi.fn(),
    fitBounds: vi.fn(),
    easeTo: vi.fn(),
    remove: vi.fn(),
    resize: vi.fn(),
    getCanvas: vi.fn(() => ({ style: {} })),
  };
  return { handlers, map };
});

vi.mock("maplibre-gl", () => ({
  Map: vi.fn(function () { return map; }),
  NavigationControl: vi.fn(),
  GeolocateControl: vi.fn(),
  Popup: vi.fn(function () { return { remove: vi.fn() }; }),
}));
vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

const settings: MapSettings = {
  map_tile_url: "https://tiles.example/{z}/{x}/{y}.png", map_tile_attribution: null,
  default_map_center_lat: 52, default_map_center_lng: 4, default_map_zoom: 11,
  routes_enabled: true, weather_enabled: false,
};

const props = {
  nodes: [], legs: [], pois: [], categories: [], poiById: {}, passedNodeIds: new Set<number>(),
  dayIndexByNode: new Map<number, number>(), states: new Map(), highlightNodeId: null, canAdd: false, isMobile: false,
  onAddNode: () => {}, onOpenPoi: () => {},
} as unknown as Omit<React.ComponentProps<typeof RouteMap>, "settings">;

describe("RouteMap basemap changes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ scale() {}, fillRect() {}, clearRect() {}, getImageData() {} } as never);
  });

  it("swaps the style and restores the route layers without refitting the map", () => {
    const { rerender } = render(<RouteMap settings={settings} {...props} />);
    handlers.load();
    const layers = map.addLayer.mock.calls.map((c) => c[0].id);
    const sources = map.addSource.mock.calls.map((c) => c[0]);
    expect(layers).toContain("route-point-highlight");
    expect(map.setStyle).not.toHaveBeenCalled();
    vi.clearAllMocks();

    rerender(<RouteMap settings={{ ...settings, map_tile_attribution: "© Example Maps" }} {...props} />);
    expect(JSON.stringify(map.setStyle.mock.calls)).toContain("© Example Maps");
    handlers["style.load"]();
    expect(map.addLayer.mock.calls.map((c) => c[0].id)).toEqual(layers);
    expect(map.addSource.mock.calls.map((c) => c[0])).toEqual(sources);
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it("starts on the dark basemap in the dark scheme, and follows a switch", () => {
    act(() => writeSchemePref("dark"));
    const positron = { ...settings, map_tile_url: "https://tiles.openfreemap.org/styles/positron" };
    render(<RouteMap settings={positron} {...props} />);
    expect(vi.mocked(MlMap).mock.lastCall![0]).toMatchObject({ style: "https://tiles.openfreemap.org/styles/dark" });
    act(() => handlers.load());
    vi.clearAllMocks();
    act(() => writeSchemePref("system"));
    expect(map.setStyle.mock.calls).toEqual([["https://tiles.openfreemap.org/styles/positron", { diff: false }]]);
    handlers["style.load"]();
    expect(map.addSource.mock.calls.map((c) => c[0])).toContain("route-line");
  });
});
