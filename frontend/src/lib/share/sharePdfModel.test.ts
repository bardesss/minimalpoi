import { afterEach, describe, expect, it, vi } from "vitest";
import { isWinAnsi, sharePdfModel } from "./sharePdfModel";
import type { RouteDetail } from "../../types/api";

function route(over: Partial<RouteDetail> = {}): RouteDetail {
  return {
    id: 1, name: "Alps Trip", start_date: "2026-07-14", end_date: null,
    scheduled_end_date: "2026-07-15", round_trip: false,
    total_distance_m: 42000, total_duration_s: 3600, nodes: [], legs: [], attachments: [],
    ...over,
  } as unknown as RouteDetail;
}
const node = (o: Partial<RouteDetail["nodes"][number]>) =>
  ({ id: 0, kind: "stop", position: 0, nights: null, notes: null, poi_id: null,
     name: "", lat: 0, lng: 0, arrive_date: null, depart_date: null,
     inbound_distance_m: null, inbound_duration_s: null, role: null, ...o }) as RouteDetail["nodes"][number];

describe("sharePdfModel", () => {
  it("builds header stats and a date range", () => {
    const m = sharePdfModel(route({ nodes: [node({ id: 1, name: "A", day_offset: 0 })] }));
    expect(m.header.name).toBe("Alps Trip");
    expect(m.header.dateRange).toBe("2026-07-14 → 2026-07-15");
    expect(m.header.stats.distance).toBe("42 km");
  });

  it("numbers middle stops globally and attaches inbound legs with estimate flag", () => {
    const m = sharePdfModel(route({
      start_date: "2026-07-14",
      nodes: [
        node({ id: 1, name: "A", day_offset: 0 }),
        node({ id: 2, name: "B", day_offset: 0 }),
      ],
      legs: [{ from_node_id: 1, to_node_id: 2, distance_m: 12000, duration_s: 1800, source: "estimate", geometry: null }],
    }));
    const rows = m.days.flatMap((d) => d.rows);
    expect(rows.map((r) => r.seq)).toEqual([1, 2]);
    expect(rows[0].inboundLeg).toBeNull();
    expect(rows[1].inboundLeg).toEqual({ text: "12 km · 30 min", estimate: true });
  });

  it("emits a Starting point bookend and a round-trip Return end bookend", () => {
    const m = sharePdfModel(route({
      round_trip: true,
      nodes: [
        node({ id: 10, name: "Home", role: "start" }),
        node({ id: 1, name: "A", day_offset: 0 }),
        node({ id: 20, name: "Home", role: "end" }),
      ],
    }));
    expect(m.startBookend).toEqual({ label: "Starting point", name: "Home" });
    expect(m.endBookend).toEqual({ label: "Ending point", name: "Return to Home", inboundLeg: null });
    // role-bearing nodes never appear as itinerary rows
    expect(m.days.flatMap((d) => d.rows).map((r) => r.name)).toEqual(["A"]);
  });

  it("uses the plain end name for a one-way route and null when unset", () => {
    const oneWay = sharePdfModel(route({
      nodes: [node({ id: 1, name: "A", day_offset: 0 }), node({ id: 20, name: "Finish", role: "end" })],
    }));
    expect(oneWay.endBookend).toEqual({ label: "Ending point", name: "Finish", inboundLeg: null });
    const none = sharePdfModel(route({ nodes: [node({ id: 1, name: "A", day_offset: 0 })] }));
    expect(none.startBookend).toBeNull();
    expect(none.endBookend).toBeNull();
  });

  describe("drives from the start and to the end", () => {
    const leg = (from_node_id: number, to_node_id: number, distance_m: number, source: "google" | "estimate" = "google") =>
      ({ from_node_id, to_node_id, distance_m, duration_s: 3600, source, geometry: null }) as RouteDetail["legs"][number];
    const home = node({ id: 10, name: "Home", role: "start" });
    const finish = node({ id: 20, name: "Finish", role: "end" });
    const hotel = node({ id: 1, name: "Hotel", kind: "stay", nights: 1, arrive_date: "2026-07-14", depart_date: "2026-07-15" });

    it("shows both drives and counts them on the first and last day", () => {
      const m = sharePdfModel(route({ nodes: [home, hotel, finish], legs: [leg(10, 1, 86000), leg(1, 20, 123000, "estimate")] }));
      expect(m.days[0].rows[0].inboundLeg).toEqual({ text: "86 km · 1 h 0 min", estimate: false });
      expect(m.endBookend?.inboundLeg).toEqual({ text: "123 km · 1 h 0 min", estimate: true });
      expect(m.days.map((d) => d.drivingTotal)).toEqual(["86 km · 1 h 0 min", "123 km · 1 h 0 min"]);
    });

    it("shows the drive back of a round trip", () => {
      const m = sharePdfModel(route({ round_trip: true, nodes: [home, hotel, { ...finish, name: "Home" }], legs: [leg(10, 1, 86000), leg(1, 20, 87000)] }));
      expect(m.endBookend).toEqual({ label: "Ending point", name: "Return to Home", inboundLeg: { text: "87 km · 1 h 0 min", estimate: false } });
    });

    it("shows the one drive of a route with only a start and an end", () => {
      const m = sharePdfModel(route({ nodes: [home, finish], legs: [leg(10, 20, 209000)] }));
      expect(m.days).toEqual([]);
      expect(m.endBookend?.inboundLeg?.text).toBe("209 km · 1 h 0 min");
    });
  });

  it("handles an empty route", () => {
    const m = sharePdfModel(route({ nodes: [] }));
    expect(m.days).toEqual([]);
    expect(m.startBookend).toBeNull();
  });

  describe("day labels", () => {
    afterEach(() => vi.restoreAllMocks());
    const labelIn = (lang: string) => {
      vi.spyOn(navigator, "language", "get").mockReturnValue(lang);
      return sharePdfModel(route({ nodes: [node({ id: 1, name: "A", day_offset: 0 })] })).days[0].label;
    };

    it("keeps the user's language when the PDF font can draw it", () => {
      expect(labelIn("nl-NL")).toBe("DI 14 JUL");
    });

    it("falls back to English when the localized label has characters the PDF font lacks", () => {
      // Polish "WT 14 LIP" is fine, but October's "PAŹ" isn't in WinAnsi.
      vi.spyOn(navigator, "language", "get").mockReturnValue("pl-PL");
      const m = sharePdfModel(route({ start_date: "2026-10-14", nodes: [node({ id: 1, name: "A", day_offset: 0 })] }));
      expect(m.days[0].label).toBe("WED 14 OCT");
      expect(labelIn("ru-RU")).toBe("TUE 14 JUL");
    });
  });
});

describe("isWinAnsi", () => {
  it("accepts Latin-1 and the Windows-1252 extras", () => {
    expect(isWinAnsi("MÄR ÉTÉ ñ")).toBe(true);
    expect(isWinAnsi("Š Ž € – “ ”")).toBe(true);
  });
  it("rejects characters outside Windows-1252", () => {
    expect(isWinAnsi("ŚR")).toBe(false);
    expect(isWinAnsi("ВТ")).toBe(false);
    expect(isWinAnsi(String.fromCharCode(0x81))).toBe(false); // C1 control, unmapped in Windows-1252
  });
});
