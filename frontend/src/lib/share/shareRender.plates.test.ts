import { beforeEach, expect, it, vi } from "vitest";
import type { RouteDetail, RouteNode } from "../../types/api";
import { PLATE, palette } from "../../theme";
import { renderShareImage } from "./shareRender";
import { SHARE_FORMATS } from "./shareFormats";

vi.mock("maplibre-gl", () => ({
  Map: class {
    constructor(options: { style: unknown }) { styles.push(options.style); }
    once(_event: string, done: () => void) { done(); }
    fitBounds() {}
    remove() {}
    getCanvas() { return { width: SHARE_FORMATS[0].width, height: SHARE_FORMATS[0].height }; }
    project([lng, lat]: [number, number]) { return { x: lng * 100, y: lat * 100 }; }
  },
}));

const styles = vi.hoisted((): unknown[] => []);
const texts: string[] = [];
const rects: { x: number; y: number; w: number; h: number; fill: string }[] = [];

beforeEach(() => {
  styles.length = 0;
  texts.length = 0;
  rects.length = 0;
  const ctx: Record<string, unknown> = {
    fillStyle: "",
    measureText: () => ({ width: 10 }),
    fillText: (text: string) => texts.push(text),
    fillRect: (x: number, y: number, w: number, h: number) => rects.push({ x, y, w, h, fill: String(ctx.fillStyle) }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  for (const name of ["scale", "drawImage", "beginPath", "moveTo", "lineTo", "stroke"]) ctx[name] = () => {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["png"])));
});

const node = (id: number, over: Partial<RouteNode> = {}): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `n${id}`, lat: id, lng: id,
  arrive_date: "2020-01-01", depart_date: "2020-01-01", inbound_distance_m: null, inbound_duration_s: null, role: null, ...over,
});

it("draws every stop's plate, none of them done, and gives a stay the heavier edge", async () => {
  // All in the past: on the map these would be "done".
  const route = {
    id: 1, name: "Trip", start_date: "2020-01-01", end_date: null, scheduled_end_date: "2020-01-02", round_trip: false,
    nodes: [node(1, { role: "start" }), node(2), node(3, { kind: "stay", nights: 1 }), node(4, { role: "end" })],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as unknown as RouteDetail;
  // The app being dark does not reach a file that is shared.
  document.documentElement.dataset.scheme = "dark";
  const settings = { map_tile_url: "https://tiles.openfreemap.org/styles/positron", default_map_center_lat: 0, default_map_center_lng: 0, default_map_zoom: 5 } as never;

  await renderShareImage({ route, settings, format: SHARE_FORMATS[0], variant: "map" });
  delete document.documentElement.dataset.scheme;
  expect(styles).toEqual(["https://tiles.openfreemap.org/styles/positron"]);

  expect(texts.filter((t) => ["▶", "1", "2", "■"].includes(t)).slice(0, 4)).toEqual(["▶", "1", "2", "■"]);
  const size = Math.round(SHARE_FORMATS[0].width * 0.034);
  const unit = size / PLATE.size;
  /** The fill inside the ink edge of the stop at (id * 100, id * 100). */
  const inside = (id: number) => rects.find((r) => Math.abs(r.x - (id * 100 - size / 2 + PLATE.edge * unit)) < 0.01)!;
  for (const id of [1, 2, 3, 4]) expect(inside(id).fill).toBe(palette.light.surface0);
  expect(inside(2).h).toBeCloseTo(size - 2 * PLATE.edge * unit);
  expect(inside(3).h).toBeCloseTo(size - (PLATE.edge + PLATE.stayEdge) * unit);
});
