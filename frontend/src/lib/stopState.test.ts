import { describe, expect, it } from "vitest";
import type { Poi, RouteDetail, RouteNode } from "../types/api";
import { missingPlaces, stopStates } from "./stopState";

const node = (id: number, over: Partial<RouteNode>): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `N${id}`, lat: 0, lng: 0,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null, ...over,
});

const START = 1, MALIBU = 2, PIER = 3, OJAI = 4, END = 5;
const route = (nodes: RouteNode[]): RouteDetail => ({
  id: 1, name: "CA", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17", node_count: nodes.length,
  created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes, legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
});
const trip = route([
  node(START, { role: "start" }),
  node(MALIBU, { kind: "stay", nights: 2, arrive_date: "2026-07-14", depart_date: "2026-07-16", poi_id: 20 }),
  node(PIER, { day_offset: 1, poi_id: 30 }),
  node(OJAI, { kind: "stay", nights: 1, arrive_date: "2026-07-16", depart_date: "2026-07-17", poi_id: 40 }),
  node(END, { role: "end" }),
]);
const on = (today: string, missing?: Set<number>) => Object.fromEntries(stopStates(trip, today, missing));

describe("stopStates", () => {
  it("marks today's stops and the stay of tonight as now", () => {
    // The second night at Malibu: its own day card is already past.
    expect(on("2026-07-15")).toEqual({ [START]: "done", [MALIBU]: "now", [PIER]: "now", [OJAI]: "ahead", [END]: "ahead" });
  });

  it("is done with a stay on the day you leave it", () => {
    expect(on("2026-07-16")).toEqual({ [START]: "done", [MALIBU]: "done", [PIER]: "done", [OJAI]: "now", [END]: "ahead" });
  });

  it("gives the end point the state of the last day", () => {
    expect(on("2026-07-17")[END]).toBe("now");
  });

  it("marks nothing as now outside the dates of the route", () => {
    expect(new Set(Object.values(on("2026-07-01")))).toEqual(new Set(["ahead"]));
    expect(new Set(Object.values(on("2026-08-01")))).toEqual(new Set(["done"]));
  });

  it("treats a stay of zero nights as a stop of its day", () => {
    const r = route([node(1, { kind: "stay", nights: 0, arrive_date: "2026-07-14", depart_date: "2026-07-14" })]);
    expect(stopStates(r, "2026-07-14").get(1)).toBe("now");
    expect(stopStates(r, "2026-07-15").get(1)).toBe("done");
  });

  it("marks a stop whose place is gone as unavailable, unless it is already behind you", () => {
    expect(on("2026-07-16", new Set([20, 30, 40]))).toMatchObject({ [MALIBU]: "done", [PIER]: "done", [OJAI]: "unavailable" });
    expect(on("2026-07-15", new Set([30]))).toMatchObject({ [PIER]: "unavailable", [MALIBU]: "now", [OJAI]: "ahead" });
  });

  it("handles a route without stops", () => {
    expect(stopStates(route([]), "2026-07-14").size).toBe(0);
  });
});

describe("missingPlaces", () => {
  const pois = [{ id: 20 }, { id: 40 }] as Poi[];
  it("names the linked places that are not in the list", () => {
    expect([...missingPlaces(trip, pois)]).toEqual([30]);
  });
  it("names none while the list is unknown", () => {
    expect(missingPlaces(trip, null).size).toBe(0);
  });
});
