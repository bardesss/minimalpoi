import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RouteTimeline, { computeDropPosition } from "./RouteTimeline";
import { groupNodesByDay, dayOffsetForDrop } from "../../lib/routeDays";
import type { Category, Poi, RouteDetail, RouteNode } from "../../types/api";
import { PLATE_LOOK, routeDayColors } from "../../theme";

// jsdom normalises inline colours to rgb(); compare in that form.
const hexToRgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

const add = vi.fn();
const update = vi.fn();
vi.mock("../../queries/hooks", () => ({
  useAddNode: () => ({ mutate: add, isPending: false }),
  useUpdateNode: () => ({ mutate: update, isPending: false }),
  useDeleteNode: () => ({ mutate: vi.fn(), isPending: false }),
  usePois: () => ({ data: [{ id: 7, name: "Utrecht", lat: 52.09, lng: 5.12 }] }),
  useUploadRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
  useSearchPlaces: () => ({ mutateAsync: vi.fn() }),
  usePlaceDraft: () => ({ mutateAsync: vi.fn() }),
  useCreatePoi: () => ({ mutateAsync: vi.fn() }),
  useCheckDuplicate: () => ({ mutateAsync: vi.fn() }),
}));

// The real place form pulls in enrichment, place search and image upload; this
// stands in for it to check the wiring either side of it.
vi.mock("./SaveAsPlaceModal", () => ({
  default: ({ node, onSaved }: { node: RouteNode; onSaved: (poiId: number) => void }) => (
    <button type="button" onClick={() => onSaved(99)}>save {node.name} as place</button>
  ),
}));

// A day's header names a place too, so look for a stop by its own row.
const ROW = { selector: '[data-testid="stop-name"]' };
const getStop = (name: string) => screen.getByText(name, ROW);
const queryStop = (name: string) => screen.queryByText(name, ROW);

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

vi.mock("../../lib/dayState", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/dayState")>();
  return { ...actual, todayIso: () => "2026-07-01" };
});

beforeEach(() => {
  add.mockClear();
  update.mockClear();
});

function node(id: number, kind: "stay" | "stop", position: number): RouteNode {
  return { id, kind, position, nights: kind === "stay" ? 1 : null, notes: null, poi_id: null, name: `N${id}`, lat: 0, lng: 0, arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, role: null };
}

const route: RouteDetail = {
  id: 1, name: "NL", start_date: "2026-07-14", end_date: "2026-07-16", scheduled_end_date: "2026-07-16", node_count: 2, created_by: 1, owner_username: "admin",
  team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [node(1, "stay", 1), node(2, "stay", 2)],
  legs: [{ from_node_id: 1, to_node_id: 2, distance_m: 28000, duration_s: 2100, source: "estimate", geometry: null }],
  attachments: [],
  total_distance_m: 28000, total_duration_s: 2100,
};

describe("computeDropPosition", () => {
  const nodes = [node(1, "stay", 1), node(2, "stay", 2), node(3, "stay", 3)];

  it("returns null for a no-op drop", () => {
    expect(computeDropPosition(nodes, 1, 1)).toBeNull();
  });

  it("drops a node to the top (before the first)", () => {
    expect(computeDropPosition(nodes, 2, 0)).toBe(0); // pos1 - 1
  });

  it("drops a node to the bottom (after the last)", () => {
    expect(computeDropPosition(nodes, 0, 2)).toBe(4); // pos3 + 1
  });

  it("drops a node into the middle between its new neighbours", () => {
    // move node at index 0 to index 1: it lands between old node2 (2) and node3 (3)
    expect(computeDropPosition(nodes, 0, 1)).toBe(2.5); // (2 + 3)/2
  });
});

describe("RouteTimeline", () => {
  it("renders nodes and the leg between them", () => {
    render(<RouteTimeline route={route} canEdit />);
    expect(getStop("N1")).toBeInTheDocument();
    expect(getStop("N2")).toBeInTheDocument();
    expect(screen.getByText("28 km")).toBeInTheDocument();
    expect(screen.getByText("35 min")).toBeInTheDocument();
  });

  it("add-stop picks a place and calls the add mutation with the day", () => {
    render(<RouteTimeline route={route} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: /add stop to tue 14 jul/i }));
    fireEvent.click(screen.getByRole("button", { name: /saved place/i }));
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ kind: "stop", poi_id: 7 }));
    expect(add.mock.calls[0][0]).toHaveProperty("day_offset");
  });

  it("offers Add stay only on a day that has no stay", () => {
    render(<RouteTimeline route={route} canEdit />);
    // Day 14 already holds a stay (N1) → no Add stay; day 16 is empty → offers it.
    expect(screen.queryByRole("button", { name: /add stay to tue 14 jul/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add stay to thu 16 jul/i })).toBeInTheDocument();
  });

  it("adds a stay to a stay-less day with a position but no day_offset", () => {
    render(<RouteTimeline route={route} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: /add stay to thu 16 jul/i }));
    fireEvent.click(screen.getByRole("button", { name: /saved place/i }));
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ kind: "stay", poi_id: 7 }));
    expect(add.mock.calls[0][0]).toHaveProperty("position");
    expect(add.mock.calls[0][0]).not.toHaveProperty("day_offset");
  });

  it("hides add controls in read-only mode", () => {
    render(<RouteTimeline route={route} canEdit={false} />);
    expect(screen.queryByRole("button", { name: /add stop/i })).not.toBeInTheDocument();
  });
});

describe("RouteTimeline day grouping", () => {
  const twoDay: RouteDetail = {
    ...route,
    start_date: "2026-07-14",
    nodes: [
      { ...node(1, "stay", 1), name: "Aalborg", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
      { ...node(2, "stay", 2), name: "Skottevik", lat: 58, lng: 8, arrive_date: "2026-07-15", depart_date: "2026-07-16", nights: 1 },
    ],
    legs: [{ from_node_id: 1, to_node_id: 2, distance_m: 232000, duration_s: 16080, source: "estimate", geometry: null }],
  };

  it("renders a day header per active day with the date label", () => {
    render(<RouteTimeline route={twoDay} canEdit />);
    expect(screen.getByText("TUE 14 JUL")).toBeInTheDocument(); // 2026-07-14 is a Tuesday
    expect(screen.getByText("WED 15 JUL")).toBeInTheDocument(); // 2026-07-15 is a Wednesday
  });

  it("shows the day's driving total on days that involve travel", () => {
    render(<RouteTimeline route={twoDay} canEdit />);
    expect(screen.getByText("232 km · 4 h 28 min")).toBeInTheDocument();
  });

  it("renders one card per day with a Day N marker", () => {
    render(<RouteTimeline route={twoDay} canEdit />);
    // twoDay spans 14->15->16 (a 1-night stay followed by another), so it
    // produces 3 day-groups: day14 (Aalborg), day15 (Skottevik + travel), and
    // day16 (empty departure day) — same "nights + 1 groups" behavior as the
    // multiNight fixture used elsewhere in this file.
    expect(screen.getAllByTestId("day-card")).toHaveLength(3);
    expect(screen.getByText("Day 1")).toBeInTheDocument();
    expect(screen.getByText("Day 2")).toBeInTheDocument();
    expect(screen.getByText("Day 3")).toBeInTheDocument();
  });
});

describe("RouteTimeline collapse", () => {
  const pastFuture: RouteDetail = {
    ...route,
    start_date: "2026-06-20",
    nodes: [
      { ...node(1, "stay", 1), name: "PastTown", arrive_date: "2026-06-20", depart_date: "2026-06-21", nights: 1 },
      { ...node(2, "stay", 2), name: "FutureTown", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
    ],
    legs: [{ from_node_id: 1, to_node_id: 2, distance_m: 100000, duration_s: 6000, source: "estimate", geometry: null }],
  };

  it("collapses past days and expands future days by default", () => {
    render(<RouteTimeline route={pastFuture} canEdit={false} />);
    expect(queryStop("PastTown")).not.toBeInTheDocument(); // 2026-06-20 < today → collapsed
    expect(getStop("FutureTown")).toBeInTheDocument();     // 2026-07-14 ≥ today → expanded
  });

  it("marks a passed day green, like its line on the map", () => {
    render(<RouteTimeline route={pastFuture} canEdit={false} />);
    const dots = screen.getAllByTestId("day-color").map((d) => d.style.background);
    const green = hexToRgb(PLATE_LOOK.done.fill);
    expect(dots[0]).toBe(green);                        // 2026-06-20: passed
    expect(dots[dots.length - 1]).not.toBe(green);      // 2026-07-15: upcoming
  });

  it("expands a collapsed past day when its header is clicked", async () => {
    render(<RouteTimeline route={pastFuture} canEdit={false} />);
    await userEvent.click(screen.getByRole("button", { name: /1 stop$/ }));
    expect(getStop("PastTown")).toBeInTheDocument();
  });
});

describe("RouteTimeline per-day add", () => {
  const multiNight: RouteDetail = {
    ...route,
    start_date: "2026-07-14",
    nodes: [
      { ...node(1, "stay", 1), name: "Hotel X", arrive_date: "2026-07-14", depart_date: "2026-07-16", nights: 2 },
    ],
    legs: [],
  };

  it("adds a stop to the middle day with that day's offset and an in-day position", async () => {
    render(<RouteTimeline route={multiNight} canEdit />);
    // Three day sections: 14 (Hotel X), 15 (empty middle = WED 15 JUL), 16 (empty departure).
    // Each day's own "+ Add stop" has a day-specific accessible name; the bottom
    // controls' "+ Add stop" is just "Add stop", so this query is unambiguous.
    await userEvent.click(screen.getByRole("button", { name: /add stop to wed 15 jul/i }));
    await userEvent.click(screen.getByRole("button", { name: /saved place/i }));
    await userEvent.click(screen.getByRole("button", { name: "Utrecht" })); // mocked saved POI
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ kind: "stop", poi_id: 7, day_offset: 1 }));
    expect(add.mock.calls[0][0].position).toBeGreaterThan(1); // positioned after Hotel X (pos 1)
  });
});

describe("RouteTimeline empty day", () => {
  const multiNight: RouteDetail = {
    ...route,
    start_date: "2026-07-14",
    nodes: [
      { ...node(1, "stay", 1), name: "Hotel X", arrive_date: "2026-07-14", depart_date: "2026-07-16", nights: 2 },
    ],
    legs: [],
  };

  it("shows a 'No stops yet.' hint on days with no stops", () => {
    render(<RouteTimeline route={multiNight} canEdit={false} />);
    // Hotel X spans 14->16, so days 15 (middle) and 16 (departure) are empty.
    expect(screen.getAllByText("No stops yet.").length).toBeGreaterThanOrEqual(1);
  });
});

describe("RouteTimeline stay-cover line", () => {
  function stayNode(id: number, name: string, arrive: string, depart: string, nights: number): RouteNode {
    return { id, kind: "stay", position: id, nights, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: arrive, depart_date: depart, inbound_distance_m: null, inbound_duration_s: null, role: null };
  }

  const twoNightStay: RouteDetail = {
    ...route,
    start_date: "2026-10-09",
    nodes: [stayNode(1, "Café de Jaren", "2026-10-09", "2026-10-11", 2)],
    legs: [],
  };

  it("shows a 'Staying at' line with the night number on a later night, but not on the arrival day", () => {
    render(<RouteTimeline route={twoNightStay} canEdit />);
    const cards = screen.getAllByTestId("day-card");
    // The line is split across a <strong> tag for the stay name, so match on the
    // card's own text content rather than getByText (which only matches a single
    // element's direct text nodes).
    expect(within(cards[1]).getByTestId("stay-cover").textContent).toBe("Staying at Café de Jaren (night 2 of 2)");
    expect(within(cards[1]).queryByText("No stops yet.")).not.toBeInTheDocument();
    expect(within(cards[0]).queryByText(/staying at/i)).not.toBeInTheDocument();
    expect(within(cards[0]).queryByTestId("stay-cover")).not.toBeInTheDocument();
  });
});

describe("RouteTimeline navigate", () => {
  const twoDay: RouteDetail = {
    ...route,
    nodes: [
      { ...node(1, "stay", 1), name: "Aalborg", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
      { ...node(2, "stay", 2), name: "Skottevik", lat: 58, lng: 8, arrive_date: "2026-07-15", depart_date: "2026-07-16", nights: 1 },
    ],
    legs: [{ from_node_id: 1, to_node_id: 2, distance_m: 232000, duration_s: 16080, source: "estimate", geometry: null }],
  };

  it("opens the per-day navigate picker even when the OS share sheet is available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share });
    try {
      render(<RouteTimeline route={twoDay} canEdit={false} />);
      await userEvent.click(screen.getAllByRole("button", { name: /navigate/i })[0]);
      // The picker modal opens rather than short-circuiting to the OS sheet;
      // native share is now an option inside the modal, not fired on tap.
      expect(screen.getByRole("button", { name: /open in google maps/i })).toBeInTheDocument();
      expect(share).not.toHaveBeenCalled();
    } finally {
      delete (navigator as unknown as { share?: unknown }).share;
    }
  });

  it("a stop's navigate button opens the modal for the hop to the next stop", async () => {
    render(<RouteTimeline route={twoDay} canEdit />);
    await userEvent.click(screen.getByRole("button", { name: /navigate from aalborg to the next stop/i }));
    expect(screen.getByText("Aalborg → Skottevik")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open in google maps/i })).toBeInTheDocument();
  });

  it("gives the last stop no navigate button, since nothing follows it", () => {
    render(<RouteTimeline route={twoDay} canEdit />);
    expect(screen.queryByRole("button", { name: /navigate from skottevik/i })).not.toBeInTheDocument();
  });
});

describe("RouteTimeline navigate modal vs live updates", () => {
  const mk = (n: number): RouteDetail => ({
    ...route,
    nodes: Array.from({ length: n }, (_, i) => ({
      ...node(i + 1, "stay", i + 1), name: `Stay${i + 1}`, lat: i,
      arrive_date: `2026-07-${14 + i}`, depart_date: `2026-07-${15 + i}`, nights: 1,
    })),
    legs: [],
  });

  it("navigate modal closes when its day disappears", async () => {
    const qc = new QueryClient();
    const ui = (r: RouteDetail) => (
      <QueryClientProvider client={qc}><RouteTimeline route={r} canEdit={false} /></QueryClientProvider>
    );
    const { rerender } = render(ui(mk(3)));
    const buttons = screen.getAllByRole("button", { name: /navigate/i });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(screen.getByRole("button", { name: /open in google maps/i })).toBeInTheDocument();

    expect(() => rerender(ui(mk(1)))).not.toThrow();
    expect(screen.queryByRole("button", { name: /open in google maps/i })).not.toBeInTheDocument();
  });
});

describe("drag a stop into another day (handler math)", () => {
  // Hotel X 2 nights (14→16). S1 sits on the arrival day (offset 0); S2 on the
  // departure day (offset null → 16).
  const multi: RouteDetail = {
    ...route,
    start_date: "2026-07-14",
    nodes: [
      { ...node(1, "stay", 1), name: "Hotel X", arrive_date: "2026-07-14", depart_date: "2026-07-16", nights: 2 },
      { ...node(2, "stop", 2), name: "S1", day_offset: 0 },
      { ...node(3, "stop", 3), name: "S2", day_offset: null },
    ],
    legs: [],
  };

  it("dragging the departure-day stop onto the arrival-day stop yields offset 0", () => {
    const groups = groupNodesByDay(multi);            // [14: X, S1], [15: empty], [16: S2]
    const position = computeDropPosition(multi.nodes, 2, 1)!; // move S2 (idx2) onto S1 (idx1) → 1.5
    const day_offset = dayOffsetForDrop(multi, groups, multi.nodes[1].id, position, multi.nodes[2].id);
    expect(position).toBe(1.5);
    expect(day_offset).toBe(0); // target day is S1's arrival day (2026-07-14) → offset 0
  });
});

describe("RouteTimeline start/end rows", () => {
  const base: RouteDetail = {
    id: 1, name: "Trip", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-14",
    node_count: 0, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false,
    can_edit: true, nodes: [], legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
  };

  const start = { id: 10, kind: "stop", role: "start", position: 0, nights: null, notes: null, poi_id: null,
    name: "Home", lat: 1, lng: 1, arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null } as const;

  it("renders the start place pinned and not draggable", () => {
    wrap(<RouteTimeline route={{ ...base, nodes: [start] }} canEdit />);
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reorder home/i })).not.toBeInTheDocument();
  });

  it("collapses the End row to 'Return to' when round trip is on", () => {
    wrap(<RouteTimeline route={{ ...base, round_trip: true, nodes: [start] }} canEdit />);
    expect(screen.getByText(/return to home/i)).toBeInTheDocument();
  });

  it("renders the round-trip return as a proper last-stop row, not a caption", () => {
    // With a start set, the backend mirrors it onto an end node. The return should
    // read as an actual pinned row on the last day — and stay read-only (no Remove
    // button; the Round trip checkbox governs it).
    const roundTrip: RouteDetail = {
      ...base,
      round_trip: true,
      nodes: [
        start,
        { ...node(1, "stay", 1), name: "Aalborg", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
        { ...end, name: "Home" }, // end mirrors the start place
      ],
    };
    wrap(<RouteTimeline route={roundTrip} canEdit />);
    const cards = screen.getAllByTestId("day-card");
    const last = cards[cards.length - 1];
    expect(within(last).getByText(/return to home/i)).toBeInTheDocument();
    // Read-only: the mirrored return can't be deleted directly.
    expect(within(last).queryByRole("button", { name: /remove return to home/i })).not.toBeInTheDocument();
  });

  const end = { id: 20, kind: "stop", role: "end", position: 6, nights: null, notes: null, poi_id: null,
    name: "Finish", lat: 9, lng: 9, arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null } as const;

  // Regression: the pinned start/end must fold WITH the day when it collapses.
  // A start rendered over a collapsed first day looked like the stay was wiped
  // and blocked adding stops (its + buttons were hidden with the day body).
  const pastTrip: RouteDetail = {
    ...base,
    start_date: "2026-06-20", // before the mocked today (2026-07-01) → collapsed
    nodes: [
      start,
      { ...node(1, "stay", 1), name: "PastStay", arrive_date: "2026-06-20", depart_date: "2026-06-21", nights: 1 },
      end,
    ],
  };

  it("folds the pinned start and end away when their day is collapsed", () => {
    wrap(<RouteTimeline route={pastTrip} canEdit />);
    // The whole day body folds: the stay, the add controls, AND the bookends —
    // no phantom "start over an empty day".
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
    expect(queryStop("PastStay")).not.toBeInTheDocument();
    expect(screen.queryByText("Finish")).not.toBeInTheDocument();
  });

  it("reveals the start, the stay, and the add controls when the collapsed day is expanded", async () => {
    wrap(<RouteTimeline route={pastTrip} canEdit />);
    await userEvent.click(screen.getByRole("button", { name: /1 stop$/ })); // expand day 20 Jun
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(getStop("PastStay")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add stop to sat 20 jun/i })).toBeInTheDocument();
  });

  it("labels the start as the first stop of the first day", () => {
    const withDays: RouteDetail = {
      ...base,
      nodes: [
        start,
        { ...node(1, "stay", 1), name: "Aalborg", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
      ],
    };
    wrap(<RouteTimeline route={withDays} canEdit />);
    const cards = screen.getAllByTestId("day-card");
    // The start place sits inside the first day card, captioned "Starting point".
    expect(within(cards[0]).getByText(/starting point/i)).toBeInTheDocument();
    expect(within(cards[0]).getByText("Home")).toBeInTheDocument();
    // The ending point caption rides in the last day card.
    expect(within(cards[cards.length - 1]).getByText(/ending point/i)).toBeInTheDocument();
  });

  it("shows the start and end as display-only rows (no inline pickers, no round-trip checkbox)", () => {
    const withEnds: RouteDetail = {
      ...base,
      nodes: [
        start,
        { ...node(1, "stay", 1), name: "Aalborg", arrive_date: "2026-07-14", depart_date: "2026-07-15", nights: 1 },
        end,
      ],
    };
    wrap(<RouteTimeline route={withEnds} canEdit />);
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("Finish")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /set start place/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /set end place/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /round trip/i })).not.toBeInTheDocument();
  });

  it("shows a muted hint when there is no start yet", () => {
    wrap(<RouteTimeline route={{ ...base, nodes: [] }} canEdit />);
    expect(screen.getByText(/no start set/i)).toBeInTheDocument();
  });
});

describe("linked places", () => {
  const poi: Poi = {
    id: 7, name: "Hotel Zoku", address: "Grote Markt 2, 2011 RD Haarlem, Netherlands",
    city: "Haarlem", country_code: "NL", lat: 52.3, lng: 4.9, category_id: 3, tags: [],
    notes: null, phone: null, email: null, website: null,
    image_url: "https://example.org/zoku.jpg", source_url: null,
    created_by: 1, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    avg_rating: 4.4, rating_count: 12,
  };
  const categories: Category[] = [{ id: 3, name: "Hotel", color: "#2563eb", icon: "bed", created_by: 1 }];
  const linked: RouteDetail = { ...route, nodes: [{ ...node(1, "stay", 1), poi_id: 7 }] };

  it("passes the linked place and its category down to the row", () => {
    wrap(<RouteTimeline route={linked} canEdit poiById={{ 7: poi }} categories={categories} />);
    expect(screen.getByTestId("stop-thumb")).toBeInTheDocument();
    expect(screen.getByText("Hotel")).toBeInTheDocument();
    expect(screen.getByText("Haarlem")).toBeInTheDocument();
  });

  it("renders bare rows when no places are passed (the public view)", () => {
    wrap(<RouteTimeline route={linked} canEdit={false} />);
    expect(screen.queryByTestId("stop-thumb")).not.toBeInTheDocument();
    expect(screen.queryByText("Haarlem")).not.toBeInTheDocument();
  });

  it("links the node to the place created from an ad-hoc stop", async () => {
    wrap(<RouteTimeline route={route} canEdit />);
    await userEvent.click(screen.getByRole("button", { name: /more actions for n1/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /save as place/i }));
    await userEvent.click(screen.getByRole("button", { name: /save n1 as place/i }));
    expect(update).toHaveBeenCalledWith({ nodeId: 1, body: { poi_id: 99 } });
  });
});

describe("focusDayKey", () => {
  // Mocked today is 2026-07-01, so a June day is passed and starts collapsed.
  const pastRoute: RouteDetail = {
    ...route,
    start_date: "2026-06-20",
    end_date: "2026-06-21",
    scheduled_end_date: "2026-06-21",
    nodes: [{ ...node(1, "stay", 1), arrive_date: "2026-06-20", depart_date: "2026-06-21" }],
    legs: [],
  };

  it("expands a collapsed day when it becomes the focused day", () => {
    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <RouteTimeline route={pastRoute} canEdit={false} />
      </QueryClientProvider>,
    );
    // Past day: collapsed, so its rows aren't rendered.
    expect(queryStop("N1")).not.toBeInTheDocument();

    rerender(
      <QueryClientProvider client={qc}>
        <RouteTimeline route={pastRoute} canEdit={false} focusDayKey="2026-06-20" />
      </QueryClientProvider>,
    );
    expect(getStop("N1")).toBeInTheDocument();
  });

  it("scrolls the focused day's card into view", () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      wrap(<RouteTimeline route={pastRoute} canEdit={false} focusDayKey="2026-06-20" />);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("leaves the itinerary alone when no day is focused (the public view)", () => {
    wrap(<RouteTimeline route={pastRoute} canEdit={false} />);
    expect(queryStop("N1")).not.toBeInTheDocument();
  });
});

describe("the route line", () => {
  // Today is mocked as 2026-07-01: night 2 of 3 at the hut.
  const hut = { ...node(1, "stay", 1), name: "Ütia de Börz", arrive_date: "2026-06-30", depart_date: "2026-07-03", nights: 3 };
  const LONG = "Rifugio Alpino Scoiattoli alle Cinque Torri sopra Cortina d’Ampezzo";
  const trip: RouteDetail = {
    ...route,
    start_date: "2026-06-30",
    nodes: [
      hut,
      { ...node(2, "stop", 2), name: "Lago di Braies", day_offset: 1 },
      { ...node(3, "stop", 3), name: LONG, day_offset: 1 },
      { ...node(4, "stop", 4), name: "Seceda", day_offset: 3, poi_id: 9 },
    ],
    legs: [{ from_node_id: 2, to_node_id: 3, distance_m: 5000, duration_s: 720, source: "google", geometry: null }],
  };
  const card = (i: number) => within(screen.getAllByTestId("day-card")[i]);
  const plates = (i: number) => card(i).queryAllByTestId("stop-plate").map((p) => [p.firstChild!.textContent, p.dataset.state]);
  const lines = (i: number) => [...screen.getAllByTestId("day-card")[i].querySelectorAll<HTMLElement>("[data-line]")].map((l) => l.style.background);

  it("gives every stop a plate in its state, the stay of tonight included", () => {
    wrap(<RouteTimeline route={trip} canEdit />);
    expect(plates(1)).toEqual([["1", "now"], ["2", "now"], ["3", "now"]]);
    expect(card(1).getByTestId("stay-cover")).toHaveTextContent("Staying at Ütia de Börz (night 2 of 3)");
    expect(plates(3)).toEqual([["4", "ahead"]]);
  });

  it("marks a stop whose place was deleted", () => {
    wrap(<RouteTimeline route={trip} canEdit missingPoiIds={new Set([9])} />);
    expect(plates(3)).toEqual([["4", "unavailable"]]);
    expect(card(3).getByText("Place deleted")).toBeInTheDocument();
    expect(card(3).queryByLabelText("Saved place")).not.toBeInTheDocument();
  });

  it("draws no line on a day with one stop or with none", () => {
    wrap(<RouteTimeline route={trip} canEdit />);
    expect(lines(3)).toEqual([]);
    expect(plates(2)).toEqual([["1", "now"]]); // the stay, with nothing after it
    expect(lines(2)).toEqual([]);
  });

  it("shows an empty day without plate or line", () => {
    wrap(<RouteTimeline route={{ ...route, nodes: [{ ...hut, arrive_date: "2026-07-02", depart_date: "2026-07-03", nights: 1 }], start_date: "2026-07-02", legs: [] }} canEdit={false} />);
    expect(card(1).getByText("No stops yet.")).toBeInTheDocument();
    expect(plates(1)).toEqual([]);
    expect(lines(1)).toEqual([]);
  });

  it("draws the line in the day's colour, and in green once travelled", async () => {
    wrap(<RouteTimeline route={{ ...trip, start_date: "2026-06-20", nodes: [{ ...node(1, "stop", 1) }, { ...node(2, "stop", 2) }, { ...hut, id: 5, arrive_date: "2026-07-02" }, { ...node(6, "stop", 6), day_offset: 0 }], legs: [] }} canEdit={false} />);
    await userEvent.click(screen.getAllByRole("button", { name: /2 stops/ })[0]);
    expect(new Set(lines(0))).toEqual(new Set([hexToRgb(PLATE_LOOK.done.fill)]));
    expect(plates(0)).toEqual([["1", "done"], ["2", "done"]]);
    expect(new Set(lines(1))).toEqual(new Set([hexToRgb(routeDayColors[1])]));
  });

  it("lets long and accented names wrap instead of cutting them off", () => {
    wrap(<RouteTimeline route={trip} canEdit />);
    for (const name of screen.getAllByTestId("stop-name")) {
      expect(name.style.whiteSpace).toBe("");
      expect(name.style.textOverflow).toBe("");
      expect(name.style.overflowWrap).toBe("anywhere");
    }
    expect(screen.getAllByTestId("stop-name").map((n) => n.textContent)).toContain(LONG);
  });
});

describe("the drives from the start and to the end", () => {
  const start: RouteNode = { ...node(10, "stop", 0), name: "Innsbruck", role: "start" };
  const end: RouteNode = { ...node(20, "stop", 0), name: "Venice", role: "end" };
  const stay: RouteNode = { ...node(1, "stay", 1), name: "Bolzano", arrive_date: "2026-07-14", depart_date: "2026-07-15" };
  const leg = (from_node_id: number, to_node_id: number, distance_m: number, source: "google" | "estimate" = "google") =>
    ({ from_node_id, to_node_id, distance_m, duration_s: 3600, source, geometry: null });
  const legs = [leg(10, 1, 86000), leg(1, 20, 123000, "estimate")];
  const trip: RouteDetail = { ...route, nodes: [start, stay, end], legs };
  const follows = (a: Element, b: Element) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  it.each([true, false])("shows each drive once, between its two points (canEdit %s)", (canEdit) => {
    render(<RouteTimeline route={trip} canEdit={canEdit} />);
    const [first, last] = screen.getAllByTestId("day-card");
    follows(within(first).getByText("Innsbruck", ROW), within(first).getByText("86 km"));
    follows(within(first).getByText("86 km"), within(first).getByText("Bolzano", ROW));
    follows(within(last).getByText("123 km"), within(last).getByText("Venice", ROW));
    expect(within(last).getByText("est.")).toBeInTheDocument();
    expect(screen.getAllByText("86 km")).toHaveLength(1);
    expect(screen.getAllByText("123 km")).toHaveLength(1);
  });

  it("counts them in the day headers", () => {
    render(<RouteTimeline route={trip} canEdit={false} />);
    const [first, last] = screen.getAllByTestId("day-card");
    expect(within(first).getByText("86 km · 1 h 0 min")).toBeInTheDocument();
    expect(within(last).getByText("123 km · 1 h 0 min")).toBeInTheDocument();
  });

  it("joins the end to its drive on a last day without stops", () => {
    render(<RouteTimeline route={trip} canEdit={false} />);
    const last = screen.getAllByTestId("day-card")[1];
    const lines = within(last).getAllByTestId("route-line");
    expect(lines[lines.length - 1].querySelector('[data-line="before"]')).not.toBeNull();
  });

  it("shows the drive back of a round trip", () => {
    render(<RouteTimeline route={{ ...trip, round_trip: true, nodes: [start, stay, { ...end, name: "Innsbruck" }] }} canEdit={false} />);
    const last = screen.getAllByTestId("day-card")[1];
    follows(within(last).getByText("123 km"), within(last).getByText("Return to Innsbruck"));
  });

  it("shows the one drive of a route with only a start and an end", () => {
    render(<RouteTimeline route={{ ...trip, nodes: [start, end], legs: [leg(10, 20, 209000)] }} canEdit />);
    expect(screen.getAllByText("209 km")).toHaveLength(1);
    follows(getStop("Innsbruck"), screen.getByText("209 km"));
    follows(screen.getByText("209 km"), getStop("Venice"));
  });

  it("shows no distance for a drive without a leg", () => {
    render(<RouteTimeline route={{ ...trip, legs: [] }} canEdit={false} />);
    expect(screen.queryByText(/ km/)).toBeNull();
    expect(getStop("Venice")).toBeInTheDocument();
  });

  it("navigates the first day from the start", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<RouteTimeline route={{ ...trip, nodes: [{ ...start, lat: 47, lng: 11 }, { ...stay, lat: 46, lng: 11 }, end] }} canEdit={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Navigate TUE 14 JUL" }));
    await userEvent.click(screen.getByRole("button", { name: /open in google maps/i }));
    const url = new URL(String(open.mock.calls[0][0]));
    expect([url.searchParams.get("origin"), url.searchParams.get("destination")]).toEqual(["47,11", "46,11"]);
    open.mockRestore();
  });
});

describe("navigate with a start and an end", () => {
  const start: RouteNode = { ...node(10, "stop", 0), name: "Innsbruck", role: "start", lat: 47, lng: 11 };
  const stay: RouteNode = { ...node(1, "stay", 1), name: "Cortina", lat: 46, lng: 12, nights: 2, arrive_date: "2026-07-14", depart_date: "2026-07-16" };
  const end: RouteNode = { ...node(20, "stop", 0), name: "Venice", role: "end", lat: 45, lng: 12 };
  const ui = (nodes: RouteNode[], canEdit = true, over: Partial<RouteDetail> = {}) =>
    <RouteTimeline route={{ ...route, nodes, legs: [], ...over }} canEdit={canEdit} />;
  const hop = (from: string) => screen.queryByRole("button", { name: new RegExp(`navigate from ${from}`, "i") });
  const day = (label: string) => screen.queryByRole("button", { name: `Navigate ${label}` });

  it("goes from the start to the first stop", async () => {
    render(ui([start, stay, end]));
    await userEvent.click(screen.getByRole("button", { name: "Navigate from Innsbruck to the next stop" }));
    expect(screen.getByText("Innsbruck → Cortina")).toBeInTheDocument();
  });

  it("goes from the last stop to the end, and nowhere from the end", async () => {
    render(ui([start, stay, end]));
    expect(hop("Venice")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Navigate from Cortina to the ending point" }));
    expect(screen.getByText("Cortina → Venice")).toBeInTheDocument();
  });

  it("goes back to the start on a round trip", async () => {
    render(ui([start, stay, { ...end, name: "Innsbruck", lat: 47, lng: 11 }], true, { round_trip: true }));
    await userEvent.click(screen.getByRole("button", { name: "Navigate from Cortina to the ending point" }));
    expect(screen.getByText("Cortina → Innsbruck")).toBeInTheDocument();
  });

  it("offers no hop from the start without a stop, and none on a read-only route", () => {
    const { unmount } = render(ui([start, end]));
    expect(hop("Innsbruck")).toBeNull();
    unmount();
    render(ui([start, stay, end], false));
    expect(hop("Innsbruck")).toBeNull();
    expect(hop("Cortina")).toBeNull();
  });

  it("gives the start no menu: it is edited in the route form", () => {
    render(ui([start, stay, end]));
    expect(screen.queryByRole("button", { name: "More actions for Innsbruck" })).toBeNull();
  });

  it("hides a day's button when that day has no drive", () => {
    render(ui([start, stay, end]));
    expect(day("TUE 14 JUL")).toBeInTheDocument();
    expect(day("WED 15 JUL")).toBeNull();
    expect(day("THU 16 JUL")).toBeInTheDocument();
  });

  it("hides every day's button for one stay without a start and an end", () => {
    render(ui([stay]));
    expect(screen.queryByRole("button", { name: /^navigate/i })).toBeNull();
  });

  it("navigates the one day of a route without stays", () => {
    render(ui([start, { ...stay, kind: "stop", nights: null, arrive_date: null, depart_date: null }, end]));
    expect(day("TUE 14 JUL")).toBeInTheDocument();
  });
});
