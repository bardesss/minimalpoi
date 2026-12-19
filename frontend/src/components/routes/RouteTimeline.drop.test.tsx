import { beforeEach, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { DragEndEvent } from "@dnd-kit/core";
import RouteTimeline from "./RouteTimeline";
import type { RouteDetail, RouteNode } from "../../types/api";

// jsdom has no layout, so a real drag finds nothing under the pointer. This
// keeps the drop zones it would find and the handler it would call.
const dnd = vi.hoisted(() => ({ zones: new Set<unknown>(), end: (_: unknown) => {} }));
vi.mock("@dnd-kit/core", async (original) => {
  const real = await original<typeof import("@dnd-kit/core")>();
  return {
    ...real,
    DndContext: (props: Parameters<typeof real.DndContext>[0]) => { dnd.end = props.onDragEnd as never; return <real.DndContext {...props} />; },
    useDroppable: (args: Parameters<typeof real.useDroppable>[0]) => { dnd.zones.add(args.id); return real.useDroppable(args); },
  };
});

const update = vi.fn();
vi.mock("../../queries/useDeletes", () => ({ useDeleteWithUndo: () => vi.fn(), useRemoveStop: () => vi.fn() }));
vi.mock("../../queries/hooks", () => ({
  useAddNode: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateNode: () => ({ mutate: update, isPending: false }),
  useUploadRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("../../lib/dayState", async (original) => ({ ...(await original<typeof import("../../lib/dayState")>()), todayIso: () => "2026-07-01" }));

const base = { notes: null, poi_id: null, lat: 0, lng: 0, inbound_distance_m: null, inbound_duration_s: null, role: null };
const stay: RouteNode = { ...base, id: 1, kind: "stay", position: 1, nights: 1, name: "N1", arrive_date: "2026-07-14", depart_date: "2026-07-15" };
const stop = (id: number, day_offset: number): RouteNode => ({ ...base, id, kind: "stop", position: id, nights: null, name: `N${id}`, arrive_date: null, depart_date: null, day_offset });
const route: RouteDetail = {
  id: 1, name: "NL", start_date: "2026-07-14", end_date: "2026-07-15", scheduled_end_date: "2026-07-15", node_count: 3, created_by: 1, owner_username: "admin",
  team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [stay, stop(2, 0), stop(3, 1)],
  legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};

beforeEach(() => { dnd.zones.clear(); update.mockClear(); });

it("takes a stop at the end of a day that has stops already", () => {
  render(<RouteTimeline route={route} canEdit />);
  expect(dnd.zones).toContain("day:1");
  act(() => dnd.end({ active: { id: 2 }, over: { id: "day:1" } } as unknown as DragEndEvent));
  expect(update).toHaveBeenCalledWith({ nodeId: 2, body: { position: 4, day_offset: 1 } });
});

it("has no such place on a route that cannot be edited", () => {
  render(<RouteTimeline route={route} canEdit={false} />);
  expect(dnd.zones).not.toContain("day:1");
});
