import { describe, expect, it } from "vitest";
import { addDays, dayAnchorName, dayIndexByNode, daysBetween, groupNodesByDay, inboundLegs, itineraryDays, nodesToFrame, type DayGroup, placeInDay, dayOffsetForDrop, dropIntoDay, stayCovering, dayForInsert, describeAdded } from "./routeDays";
import type { RouteDetail, RouteLeg, RouteNode } from "../types/api";

function stay(id: number, position: number, name: string, arrive: string, depart: string, nights: number): RouteNode {
  return { id, kind: "stay", position, nights, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: arrive, depart_date: depart, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null };
}
function stop(id: number, position: number, name: string): RouteNode {
  return { id, kind: "stop", position, nights: null, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null };
}
function leg(from: number, to: number, distance_m: number, duration_s: number): RouteLeg {
  return { from_node_id: from, to_node_id: to, distance_m, duration_s, source: "estimate", geometry: null };
}

// Aalborg(14→15) · Skottevik(15→16) · Fennefossen,Reiårsfossen(stops,16) · Silver(16→17) · Låtefossen,Bondhus(stops,17)
const route: RouteDetail = {
  id: 1, name: "NL", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17",
  node_count: 7, created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [
    stay(1, 1, "Aalborg", "2026-07-14", "2026-07-15", 1),
    stay(2, 2, "Skottevik", "2026-07-15", "2026-07-16", 1),
    stop(3, 3, "Fennefossen"),
    stop(4, 4, "Reiårsfossen"),
    stay(5, 5, "Silver Garden", "2026-07-16", "2026-07-17", 1),
    stop(6, 6, "Låtefossen"),
    stop(7, 7, "Bondhusvatnet"),
  ],
  legs: [
    leg(1, 2, 232000, 16080),  // Aalborg → Skottevik  (counts to day 15)
    leg(2, 3, 84000, 5040),    // Skottevik → Fennefossen (day 16)
    leg(3, 4, 56000, 3120),    // Fennefossen → Reiårsfossen (day 16)
    leg(4, 5, 27000, 1560),    // Reiårsfossen → Silver (day 16)
    leg(5, 6, 179000, 9600),   // Silver → Låtefossen (day 17)
    leg(6, 7, 35000, 2400),    // Låtefossen → Bondhus (day 17)
  ],
  attachments: [], total_distance_m: 613000, total_duration_s: 37800,
};

describe("groupNodesByDay", () => {
  it("splits the itinerary into one group per active calendar day", () => {
    const groups = groupNodesByDay(route);
    expect(groups.map((g) => g.dayKey)).toEqual(["2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"]);
  });

  it("assigns stops to the day they are travelled (previous stay's departure)", () => {
    const groups = groupNodesByDay(route);
    const day16 = groups.find((g) => g.dayKey === "2026-07-16")!;
    expect(day16.nodes.map((n) => n.name)).toEqual(["Fennefossen", "Reiårsfossen", "Silver Garden"]);
  });

  it("sums each day's driving from the inbound legs of its nodes", () => {
    const groups = groupNodesByDay(route);
    const byDay = Object.fromEntries(groups.map((g) => [g.dayKey, g]));
    expect(byDay["2026-07-14"].driving_distance_m).toBe(0);          // first node, no inbound leg
    expect(byDay["2026-07-15"].driving_distance_m).toBe(232000);
    expect(byDay["2026-07-16"].driving_distance_m).toBe(167000);     // 84 + 56 + 27
    expect(byDay["2026-07-16"].driving_duration_s).toBe(9720);       // 5040 + 3120 + 1560
    expect(byDay["2026-07-17"].driving_distance_m).toBe(214000);     // 179 + 35
  });

  it("returns an empty array for a route with no nodes", () => {
    expect(groupNodesByDay({ ...route, nodes: [], legs: [] })).toEqual([]);
  });
});

describe("addDays / daysBetween", () => {
  it("adds days without timezone shift", () => {
    expect(addDays("2026-07-14", 2)).toBe("2026-07-16");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("counts whole days between ISO dates", () => {
    expect(daysBetween("2026-07-14", "2026-07-16")).toBe(2);
    expect(daysBetween("2026-07-16", "2026-07-16")).toBe(0);
  });
});

describe("groupNodesByDay multi-night", () => {
  // Hotel X: 2 nights (14→16). Stops on offset 0 (arrival), 1 (middle), null (departure).
  const multi: RouteDetail = {
    id: 2, name: "M", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
    node_count: 4, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [
      { ...stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2) },
      { ...stop(2, 2, "Arrival stop"), day_offset: 0 },
      { ...stop(3, 3, "Middle stop"), day_offset: 1 },
      { ...stop(4, 4, "Depart stop"), day_offset: null },
    ],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail;

  it("emits one group per calendar day of the stay's span", () => {
    expect(groupNodesByDay(multi).map((g) => g.dayKey)).toEqual(["2026-07-14", "2026-07-15", "2026-07-16"]);
  });

  it("places stops on the day named by their offset (null = departure day)", () => {
    const byDay = Object.fromEntries(groupNodesByDay(multi).map((g) => [g.dayKey, g.nodes.map((n) => n.name)]));
    expect(byDay["2026-07-14"]).toEqual(["Hotel X", "Arrival stop"]);
    expect(byDay["2026-07-15"]).toEqual(["Middle stop"]);
    expect(byDay["2026-07-16"]).toEqual(["Depart stop"]);
  });

  it("keeps an empty middle day when nothing is scheduled there", () => {
    const noMiddle = { ...multi, nodes: [multi.nodes[0]] } as RouteDetail; // just the 2-night stay
    const groups = groupNodesByDay(noMiddle);
    expect(groups.map((g) => g.dayKey)).toEqual(["2026-07-14", "2026-07-15", "2026-07-16"]);
    expect(groups[1].nodes).toEqual([]); // middle day exists but is empty
  });

  it("clamps an over-range offset to the departure day", () => {
    const over = { ...multi, nodes: [multi.nodes[0], { ...stop(9, 9, "Far"), day_offset: 5 }] } as RouteDetail;
    const byDay = Object.fromEntries(groupNodesByDay(over).map((g) => [g.dayKey, g.nodes.map((n) => n.name)]));
    expect(byDay["2026-07-16"]).toContain("Far"); // clamp(5, 0, 2) = 2 → departure day
  });
});

describe("placeInDay", () => {
  const multi: RouteDetail = {
    id: 3, name: "P", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
    node_count: 3, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [
      { ...stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2) },
      { ...stop(2, 2, "Arrival stop"), day_offset: 0 },
      { ...stop(3, 3, "Depart stop"), day_offset: null },
    ],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail;
  const groups = groupNodesByDay(multi); // [14: X, Arrival], [15: empty], [16: Depart]

  it("targets the middle (empty) day with an offset of 1 and a position after that day's block", () => {
    const { day_offset, position } = placeInDay(multi, groups, 1);
    expect(day_offset).toBe(1);
    // anchor is the last node on/before day 15 → "Arrival stop" (pos 2); next is "Depart stop" (pos 3)
    expect(position).toBeGreaterThan(2);
    expect(position).toBeLessThan(3);
  });

  it("targets the arrival day with offset 0", () => {
    expect(placeInDay(multi, groups, 0).day_offset).toBe(0);
  });

  const pinned = (nodes: RouteNode[]): RouteDetail => ({
    id: 6, name: "R", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-14",
    node_count: nodes.length, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes, legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail);

  it("appends after the last middle stop when start/end share position 1", () => {
    const r = pinned([
      { ...stop(1, 1, "Start"), role: "start" },
      stop(2, 1, "A"),
      stop(3, 2, "B"),
      { ...stop(4, 1, "End"), role: "end" },
    ]);
    const g = groupNodesByDay(r);
    expect(placeInDay(r, g, g.length - 1).position).toBeGreaterThan(2);
  });

  it("with one middle stop returns a position strictly greater than it", () => {
    const r = pinned([
      { ...stop(1, 1, "Start"), role: "start" },
      stop(2, 1, "A"),
      { ...stop(3, 1, "End"), role: "end" },
    ]);
    const g = groupNodesByDay(r);
    expect(placeInDay(r, g, g.length - 1).position).toBeGreaterThan(1);
  });
});

describe("dayOffsetForDrop", () => {
  const multi: RouteDetail = {
    id: 4, name: "D", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
    node_count: 3, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [
      { ...stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2) },
      { ...stop(2, 2, "S1"), day_offset: 0 },   // arrival day
      { ...stop(3, 3, "S2"), day_offset: null }, // departure day
    ],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail;
  const groups = groupNodesByDay(multi);

  it("computes the target day's offset when dropping onto a node in another day", () => {
    // drag S1 (arrival) to just after S2 (departure day, key 2026-07-16) at position 3.5
    expect(dayOffsetForDrop(multi, groups, 3, 3.5, 2)).toBe(2); // depart day = offset 2
  });
});

describe("nodesToFrame", () => {
  const at = (dayKey: string, ...names: string[]) => ({ dayKey, nodes: names.map((name) => ({ name, kind: "stop" })) }) as unknown as DayGroup;
  const hut = { name: "Hut", kind: "stay", arrive_date: "2026-10-09", depart_date: "2026-10-12" } as RouteNode;
  const groups = [at("2026-10-09", "Hut"), at("2026-10-10", "Lake"), at("2026-10-11"), at("2026-10-12"), at("2026-10-13", "Town")];
  const frame = (i: number) => nodesToFrame([hut], groups, i).map((n) => n.name);

  it("takes the day's stops with the one it drives from", () => expect(frame(1)).toEqual(["Hut", "Lake"]));
  it("shows where you sleep on a day without stops", () => expect(frame(2)).toEqual(["Hut"]));
  it("falls back to the last stop before a day without stops or stay", () => expect(frame(3)).toEqual(["Lake"]));
  it("looks past empty days for where a day drives from", () => expect(frame(4)).toEqual(["Lake", "Town"]));
  it("has nothing before the first day", () => expect(frame(0)).toEqual(["Hut"]));

  describe("with a start and an end", () => {
    const start = { name: "Start", kind: "stop", role: "start" } as RouteNode;
    const end = { name: "End", kind: "stop", role: "end" } as RouteNode;
    const names = (nodes: RouteNode[], days: DayGroup[], i: number) => nodesToFrame(nodes, days, i).map((n) => n.name);

    it("adds the start to the first day and the end to the last", () => {
      expect(names([start, hut, end], groups, 0)).toEqual(["Start", "Hut"]);
      expect(names([start, hut, end], groups, 1)).toEqual(["Hut", "Lake"]);
      expect(names([start, hut, end], groups, 4)).toEqual(["Lake", "Town", "End"]);
    });
    it("adds only the one that is set", () => {
      expect(names([start, hut], groups, 4)).toEqual(["Lake", "Town"]);
      expect(names([hut, end], groups, 0)).toEqual(["Hut"]);
    });
    it("frames the drive to the end on a last day without stops", () =>
      expect(names([start, hut, end], groups.slice(0, 4), 3)).toEqual(["Lake", "End"]));
    it("adds both to the one day of a route without stays", () =>
      expect(names([start, end], [at("2026-10-09", "Lake")], 0)).toEqual(["Start", "Lake", "End"]));
  });
});

describe("stayCovering", () => {
  const nodes = [stay(1, 1, "Café de Jaren", "2026-10-09", "2026-10-12", 3), stop(2, 2, "Rijksmuseum")];
  it("returns the stay and night number for a middle night", () => {
    expect(stayCovering(nodes, "2026-10-10")).toEqual({ node: nodes[0], night: 2, nights: 3 });
    expect(stayCovering(nodes, "2026-10-11")).toEqual({ node: nodes[0], night: 3, nights: 3 });
  });
  it("is null on the arrive day, the depart day and outside the stay", () => {
    expect(stayCovering(nodes, "2026-10-09")).toBeNull();
    expect(stayCovering(nodes, "2026-10-12")).toBeNull();
    expect(stayCovering(nodes, "2026-10-20")).toBeNull();
  });
  it("ignores stays without dates", () => {
    const undated = { ...nodes[0], arrive_date: null, depart_date: null };
    expect(stayCovering([undated], "2026-10-10")).toBeNull();
  });
});

describe("dayAnchorName", () => {
  // Hotel X: 2 nights (14→16), so the 15th is a quiet middle day.
  const multi: RouteDetail = {
    id: 3, name: "A", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
    node_count: 3, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [
      stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2),
      { ...stop(2, 2, "Museum"), day_offset: 0 },
      { ...stop(3, 3, "Depart stop"), day_offset: null },
    ],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail;
  const groupsOf = (r: RouteDetail) => groupNodesByDay(r);

  it("names the day after the stay you arrive at", () => {
    const groups = groupsOf(multi);
    // The 14th holds both the stay and a stop; the stay wins.
    expect(dayAnchorName(multi.nodes, groups[0])).toBe("Hotel X");
  });

  it("falls back to the stay you're already based in on a quiet middle day", () => {
    const groups = groupsOf(multi);
    expect(groups[1].nodes).toEqual([]);
    expect(dayAnchorName(multi.nodes, groups[1])).toBe("Hotel X");
  });

  it("falls back to the day's last stop when no stay covers it", () => {
    // Stops only, so no stay arrives on the day and none covers it.
    const stopsOnly = {
      ...multi,
      nodes: [stop(5, 1, "Beach"), stop(6, 2, "Lighthouse")],
    } as RouteDetail;
    const groups = groupsOf(stopsOnly);
    expect(dayAnchorName(stopsOnly.nodes, groups[0])).toBe("Lighthouse");
  });

  it("returns null for a day with nothing to name it after", () => {
    // A stay's own middle day, asked about with the stay removed from `nodes`:
    // nothing arrives, nothing covers it, and the group is empty.
    const groups = groupsOf({ ...multi, nodes: [multi.nodes[0]] } as RouteDetail);
    expect(dayAnchorName([], groups[1])).toBeNull();
  });
});

describe("dropIntoDay", () => {
  const multi: RouteDetail = {
    id: 5, name: "E", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
    node_count: 3, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [
      { ...stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2) },
      { ...stop(2, 2, "S1"), day_offset: 0 },   // arrival day (14)
      { ...stop(3, 3, "S2"), day_offset: null }, // departure day (16)
    ],
    legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  } as RouteDetail;
  const groups = groupNodesByDay(multi); // [14: X, S1], [15: empty], [16: S2]

  it("drops a stop onto the empty middle day with that day's offset, excluding itself", () => {
    // Drag S2 onto the empty day 15 (index 1).
    const { day_offset, position } = dropIntoDay(multi, groups, 1, 3);
    expect(day_offset).toBe(1);              // 2026-07-15 is one day into the stay
    expect(position).toBe(3);                // after S1 (the last node before day 15)
  });

  it("anchors on the target day's own nodes when it isn't empty", () => {
    // Drag S1 onto day 16 (index 2), which holds S2.
    const { day_offset, position } = dropIntoDay(multi, groups, 2, 2);
    expect(day_offset).toBe(2);              // departure day
    expect(position).toBe(4);                // after S2 (pos 3)
  });

  it("ignores role nodes when picking next", () => {
    const r: RouteDetail = {
      ...multi,
      nodes: [
        { ...stop(10, 1, "Start"), role: "start" },
        stop(2, 1, "A"),
        stop(3, 2, "B"),
        stop(4, 3, "C"),
        { ...stop(11, 1, "End"), role: "end" },
      ],
    };
    const g = groupNodesByDay(r);
    // Drag C onto the last day: anchor B (pos 2); next must be none, not the end node (pos 1).
    const { position } = dropIntoDay(r, g, g.length - 1, 4);
    expect(position).toBeGreaterThan(2);
  });
});

describe("dayIndexByNode", () => {
  it("maps each node to the index of the first day group it appears in", () => {
    const m = dayIndexByNode(route);
    expect(m.get(1)).toBe(0); // Aalborg arrives on day 14
    expect(m.get(2)).toBe(1); // Skottevik arrives on day 15
    expect(m.get(3)).toBe(2); // Fennefossen travelled on day 16
    expect(m.get(7)).toBe(3); // Bondhusvatnet travelled on day 17
  });

  it("maps a multi-night stay to its arrival day and a later stop to its own day", () => {
    const multi: RouteDetail = {
      ...route,
      nodes: [stay(1, 1, "Oslo", "2026-07-14", "2026-07-17", 3), stop(2, 2, "Drammen")],
      legs: [],
    };
    const m = dayIndexByNode(multi);
    expect(m.get(1)).toBe(0); // arrival day, not one of the later nights
    expect(m.get(2)).toBe(3); // departure/travel day 17 -> fourth group
  });
});

describe("dayForInsert", () => {
  const base: RouteDetail = {
    id: 3, name: "A", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17",
    node_count: 0, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes: [], legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  };
  const two = [stay(1, 1, "Hotel X", "2026-07-14", "2026-07-16", 2), stay(2, 2, "Hotel Y", "2026-07-16", "2026-07-17", 1)];

  it("is the first day of an empty route", () => {
    expect(dayForInsert(base, null)).toBe("2026-07-14");
  });
  it("is the departure day after a two-night stay", () => {
    expect(dayForInsert({ ...base, nodes: two.slice(0, 1) }, null)).toBe("2026-07-16");
  });
  it("is the travel day between two stays", () => {
    expect(dayForInsert({ ...base, nodes: two }, 1.5)).toBe("2026-07-16");
    expect(dayForInsert({ ...base, nodes: two }, null)).toBe("2026-07-17");
  });
  it("names the stop, its day and its number from the server's answer", () => {
    const before = { ...base, nodes: two };
    const after = { ...base, nodes: [two[0], stop(9, 1.5, "Ortisei"), two[1]] };
    expect(describeAdded(before, after, "en-GB")).toBe("Added Ortisei to THU 16 JUL as stop 2");
    expect(describeAdded(after, after, "en-GB")).toBeNull();
  });
});

// Innsbruck (start) · Bolzano(14→15) · Cortina(15→17, so 16 and 17 have no stops) · Venice (end)
describe("drives from the start and to the end", () => {
  const start: RouteNode = { ...stop(10, 1, "Innsbruck"), role: "start" };
  const end: RouteNode = { ...stop(20, 1, "Venice"), role: "end" };
  const bolzano = stay(1, 1, "Bolzano", "2026-07-14", "2026-07-15", 1);
  const cortina = stay(2, 2, "Cortina", "2026-07-15", "2026-07-17", 2);
  const build = (nodes: RouteNode[], legs: RouteLeg[], over: Partial<RouteDetail> = {}): RouteDetail => ({
    ...route, nodes, legs,
    total_distance_m: legs.reduce((sum, l) => sum + l.distance_m, 0),
    total_duration_s: legs.reduce((sum, l) => sum + l.duration_s, 0),
    ...over,
  });
  const km = (r: RouteDetail) => itineraryDays(r).map((g) => g.driving_distance_m / 1000);
  const expectDaysToAddUp = (r: RouteDetail) => {
    const days = itineraryDays(r);
    expect(days.reduce((sum, g) => sum + g.driving_distance_m, 0)).toBe(r.total_distance_m);
    expect(days.reduce((sum, g) => sum + g.driving_duration_s, 0)).toBe(r.total_duration_s);
  };

  it("counts the first drive on the first day and the last drive on the last day", () => {
    const r = build([start, stay(1, 1, "Bolzano", "2026-07-14", "2026-07-15", 1), stop(3, 2, "Cortina"), end],
      [leg(10, 1, 86000, 4800), leg(1, 3, 110000, 7200), leg(3, 20, 123000, 6600)]);
    expect(km(r)).toEqual([86, 233]);
    expectDaysToAddUp(r);
  });

  it("counts the drive to the end on a last day without stops", () => {
    const r = build([start, bolzano, cortina, end],
      [leg(10, 1, 86000, 4800), leg(1, 2, 110000, 7200), leg(2, 20, 123000, 6600)]);
    expect(itineraryDays(r).map((g) => g.nodes.length)).toEqual([1, 1, 0, 0]);
    expect(km(r)).toEqual([86, 110, 0, 123]);
    expectDaysToAddUp(r);
  });

  it("counts the drive back on the last day of a round trip", () => {
    const r = build([start, bolzano, { ...end, name: "Innsbruck" }],
      [leg(10, 1, 86000, 4800), leg(1, 20, 86000, 4900)], { round_trip: true });
    expect(km(r)).toEqual([86, 86]);
    expectDaysToAddUp(r);
  });

  it("counts both drives on the one day of a route without stays", () => {
    const r = build([start, stop(3, 1, "Brixen"), end], [leg(10, 3, 80000, 4000), leg(3, 20, 200000, 9000)]);
    expect(km(r)).toEqual([280]);
    expectDaysToAddUp(r);
  });

  it("changes nothing for a route without a start and an end", () => {
    expect(itineraryDays(route)).toEqual(groupNodesByDay(route));
    expectDaysToAddUp(route);
  });

  it("works with only a start or only an end", () => {
    const onlyStart = build([start, bolzano], [leg(10, 1, 86000, 4800)]);
    const onlyEnd = build([bolzano, end], [leg(1, 20, 123000, 6600)]);
    expect(km(onlyStart)).toEqual([86, 0]);
    expect(km(onlyEnd)).toEqual([0, 123]);
    expectDaysToAddUp(onlyStart);
    expectDaysToAddUp(onlyEnd);
  });

  it("adds nothing for a drive without a leg", () => {
    const r = build([start, bolzano, end], [leg(1, 20, 123000, 6600)]);
    expect(km(r)).toEqual([0, 123]);
    expectDaysToAddUp(r);
  });

  it("has no days for a route with only a start and an end, and keeps the start and end out of the days", () => {
    expect(itineraryDays(build([start, end], [leg(10, 20, 209000, 11000)]))).toEqual([]);
    const names = itineraryDays(build([start, bolzano, end], [])).flatMap((g) => g.nodes.map((n) => n.name));
    expect(names).toEqual(["Bolzano"]);
  });

  describe("inboundLegs", () => {
    it("finds the leg into each node, the first stop and the end included", () => {
      const legs = [leg(10, 1, 86000, 4800), leg(1, 20, 123000, 6600)];
      const inbound = inboundLegs(build([start, bolzano, end], legs));
      expect([...inbound]).toEqual([[1, legs[0]], [20, legs[1]]]);
    });

    it("finds the direct drive of a route with only a start and an end", () => {
      const direct = leg(10, 20, 209000, 11000);
      expect(inboundLegs(build([start, end], [direct])).get(20)).toBe(direct);
    });

    it("leaves out the zero-length leg of a round trip without stops", () => {
      expect(inboundLegs(build([start, end], [leg(10, 20, 0, 0)], { round_trip: true })).size).toBe(0);
    });

    it("ignores legs between nodes that do not follow each other", () => {
      expect(inboundLegs(build([start, bolzano, end], [leg(10, 20, 209000, 11000)])).size).toBe(0);
    });
  });
});
