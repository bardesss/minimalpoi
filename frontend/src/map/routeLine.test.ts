import { describe, expect, it } from "vitest";
import { routeLine } from "./routeLine";

const nodes = [
  { id: 1, kind: "stay", name: "A", lat: 52.3, lng: 4.9, position: 1 },
  { id: 2, kind: "stop", name: "B", lat: 52.1, lng: 5.1, position: 2 },
] as any;

describe("routeLine", () => {
  it("builds one line segment per leg in [lng,lat] order", () => {
    const { line } = routeLine(nodes);
    expect(line.features).toHaveLength(1);
    expect(line.features[0].geometry.coordinates).toEqual([[4.9, 52.3], [5.1, 52.1]]);
  });
  it("numbers points by order and carries kind", () => {
    const { points } = routeLine(nodes);
    expect(points.features).toHaveLength(2);
    expect(points.features[0].properties).toMatchObject({ order: 0, kind: "stay", name: "A" });
  });
  it("has no segments when fewer than 2 nodes", () => {
    expect(routeLine([nodes[0]]).line.features).toHaveLength(0);
  });

  it("uses a leg's decoded polyline geometry when present", () => {
    const legs = [{ from_node_id: 1, to_node_id: 2, geometry: "_p~iF~ps|U_ulLnnqC" }] as any;
    const { line } = routeLine(nodes, legs);
    expect(line.features[0].geometry.coordinates).toEqual([[-120.2, 38.5], [-120.95, 40.7]]);
  });

  it("falls back to a straight segment for legs without geometry", () => {
    const legs = [{ from_node_id: 1, to_node_id: 2, geometry: null }] as any;
    const { line } = routeLine(nodes, legs);
    expect(line.features[0].geometry.coordinates).toEqual([[4.9, 52.3], [5.1, 52.1]]);
  });

  it("keeps one feature per leg when stitching multiple legs", () => {
    const three = [...nodes, { id: 3, kind: "stay", name: "C", lat: 51.9, lng: 5.3, position: 3 }] as any;
    const legs = [
      { from_node_id: 1, to_node_id: 2, geometry: null },
      { from_node_id: 2, to_node_id: 3, geometry: "_p~iF~ps|U_ulLnnqC" },
    ] as any;
    const { line } = routeLine(three, legs);
    expect(line.features).toHaveLength(2);
    expect(line.features[0].geometry.coordinates).toEqual([[4.9, 52.3], [5.1, 52.1]]);
    expect(line.features[1].geometry.coordinates).toEqual([[-120.2, 38.5], [-120.95, 40.7]]);
  });

  it("marks a segment passed when its destination node is passed", () => {
    expect(routeLine(nodes, [], new Set([2])).line.features[0].properties!.passed).toBe(true);
    expect(routeLine(nodes, [], new Set([1])).line.features[0].properties!.passed).toBe(false);
  });

  it("carries each stop's state, ahead when there is none", () => {
    const { points } = routeLine(nodes, [], new Set(), new Map(), new Map([[2, "now"]]));
    expect(points.features.slice(0, 2).map((f) => f.properties!.state)).toEqual(["ahead", "now"]);
  });

  it("numbers middle nodes 1..N by seq and skips role nodes", () => {
    const mk = (id: number, role: string | null) => ({
      id, kind: "stop", role, position: id, nights: null, notes: null, poi_id: null,
      name: `n${id}`, lat: id, lng: id, arrive_date: null, depart_date: null,
      inbound_distance_m: null, inbound_duration_s: null,
    });
    const nodes = [mk(1, "start"), mk(2, null), mk(3, null), mk(4, "end")] as any;
    const { points } = routeLine(nodes);
    const p = points.features.map((f) => f.properties!);
    expect(p[0].role).toBe("start");
    expect(p[0].seq).toBeUndefined();
    expect(p[1].seq).toBe(1);
    expect(p[2].seq).toBe(2);
    expect(p[3].role).toBe("end");
    expect(p[3].seq).toBeUndefined();
  });

  it("tags points and segments with their day index", () => {
    const mkNode = (id: number, lat: number, lng: number) =>
      ({ id, kind: "stop", role: null, position: id, nights: null, notes: null, poi_id: null,
        name: `n${id}`, lat, lng, arrive_date: null, depart_date: null,
        inbound_distance_m: null, inbound_duration_s: null }) as any;
    const nodes = [mkNode(1, 0, 0), mkNode(2, 1, 1), mkNode(3, 2, 2)];
    const days = new Map([[1, 0], [2, 0], [3, 1]]);
    const { line, points } = routeLine(nodes, [], new Set(), days);
    expect(points.features.map((f) => f.properties!.day)).toEqual([0, 0, 1]);
    // segment 1→2 drives into node 2 (day 0), 2→3 into node 3 (day 1)
    expect(line.features.map((f) => f.properties!.day)).toEqual([0, 1]);
  });

  it("carries a formatted travel label and the raw numbers on a segment", () => {
    const legs = [{ from_node_id: 1, to_node_id: 2, distance_m: 163000, duration_s: 9900, geometry: null }] as any;
    const { line } = routeLine(nodes, legs);
    expect(line.features[0].properties).toMatchObject({
      distance_m: 163000,
      duration_s: 9900,
      label: "163 km · 2 h 45 min",
    });
  });

  it("flags a haversine-estimated leg in its label", () => {
    const legs = [{ from_node_id: 1, to_node_id: 2, distance_m: 163000, duration_s: 9900, source: "estimate", geometry: null }] as any;
    const { line } = routeLine(nodes, legs);
    expect(line.features[0].properties!.label).toBe("163 km · 2 h 45 min · est.");
  });

  it("omits the label when there is no leg for the pair", () => {
    const { line } = routeLine(nodes);
    expect(line.features[0].properties).not.toHaveProperty("label");
  });

  it("omits the label rather than formatting a leg with no numbers", () => {
    const legs = [{ from_node_id: 1, to_node_id: 2, geometry: null }] as any;
    const { line } = routeLine(nodes, legs);
    expect(line.features[0].properties).not.toHaveProperty("label");
  });

  it("defaults the day to 0 when no day map is given", () => {
    const mkNode = (id: number, lat: number, lng: number) =>
      ({ id, kind: "stop", role: null, position: id, nights: null, notes: null, poi_id: null,
        name: `n${id}`, lat, lng, arrive_date: null, depart_date: null,
        inbound_distance_m: null, inbound_duration_s: null }) as any;
    const nodes = [mkNode(1, 0, 0), mkNode(2, 1, 1)];
    const { line, points } = routeLine(nodes);
    expect(points.features.every((f) => f.properties!.day === 0)).toBe(true);
    expect(line.features[0].properties!.day).toBe(0);
  });
});
