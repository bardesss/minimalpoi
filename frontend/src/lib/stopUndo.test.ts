import { describe, expect, it } from "vitest";
import type { RouteDetail, RouteNode } from "../types/api";
import { describeRemoval, nodeToCreate, restorePosition } from "./stopUndo";

const node = (id: number, over: Partial<RouteNode> = {}): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `S${id}`, lat: id, lng: id,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null, ...over,
});
const route = (nodes: RouteNode[], end = "2026-07-20"): RouteDetail => ({
  id: 1, name: "R", start_date: "2026-07-14", end_date: null, scheduled_end_date: end, node_count: nodes.length,
  created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes, legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
});
const without = (r: RouteDetail, id: number, end = r.scheduled_end_date) => route(r.nodes.filter((n) => n.id !== id), end);

describe("nodeToCreate", () => {
  it("keeps the link, nights, notes, day and position", () => {
    expect(nodeToCreate(node(3, { kind: "stay", poi_id: 7, nights: 2, notes: "late" })))
      .toEqual({ kind: "stay", poi_id: 7, nights: 2, notes: "late", day_offset: null, position: 3 });
  });
  it("sends the point itself for a stop without a place", () => {
    expect(nodeToCreate(node(3, { day_offset: 1 })))
      .toEqual({ kind: "stop", name: "S3", lat: 3, lng: 3, nights: null, notes: null, day_offset: 1, position: 3 });
  });
});

describe("restorePosition", () => {
  it("is the old position when it is free", () => {
    expect(restorePosition([node(1), node(3)], node(2))).toBe(2);
  });
  it("is the gap right after a stop that took it", () => {
    expect(restorePosition([node(1), node(9, { position: 2 }), node(3)], node(2))).toBe(2.5);
    expect(restorePosition([node(1), node(9, { position: 2 })], node(2))).toBe(3);
  });
  it("ignores the start and end, whose position means nothing", () => {
    expect(restorePosition([node(9, { position: 2, role: "start" })], node(2))).toBe(2);
  });
});

describe("describeRemoval", () => {
  const nine = route([node(90, { role: "start" }), ...Array.from({ length: 9 }, (_, i) => node(i + 1))]);

  it("says which stops got another number", () => {
    expect(describeRemoval(nine, without(nine, 3), nine.nodes[3])).toBe("Removed stop 3, S3. Stops 4 to 9 are now 3 to 8.");
    expect(describeRemoval(nine, without(nine, 8), nine.nodes[8])).toBe("Removed stop 8, S8. Stop 9 is now 8.");
    expect(describeRemoval(nine, without(nine, 9), nine.nodes[9])).toBe("Removed stop 9, S9.");
  });
  it("leaves the numbers out when someone else changed the route too", () => {
    const after = route([node(50), ...without(nine, 3).nodes]);
    expect(describeRemoval(nine, after, nine.nodes[3])).toBe("Removed stop 3, S3.");
  });
  it("says that later days moved when a stay went", () => {
    const r = route([node(1, { kind: "stay", nights: 2 }), node(2, { kind: "stay", nights: 1 })], "2026-07-17");
    expect(describeRemoval(r, without(r, 1, "2026-07-15"), r.nodes[0])).toBe("Removed stop 1, S1. Stop 2 is now 1. Later days start 2 days earlier.");
    expect(describeRemoval(r, without(r, 2, "2026-07-16"), r.nodes[1])).toBe("Removed stop 2, S2.");
  });
  it("still names the stop without a route to compare with", () => {
    expect(describeRemoval(undefined, nine, node(3))).toBe("Removed S3.");
  });
});
