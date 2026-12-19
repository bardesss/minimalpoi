import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { clientId } from "../lib/clientId";
import { useRouteEvents } from "./useRouteEvents";
import type { RouteDetail } from "../types/api";

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onmessage: ((e: { data: string }) => void) | null = null;
  onopen: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  closed = false;
  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }
  emit(data: string) {
    this.onmessage?.({ data });
  }
  open() {
    this.onopen?.({});
  }
  close() {
    this.closed = true;
  }
}

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

function detail(over: Partial<RouteDetail> = {}): RouteDetail {
  return {
    id: 1, name: "T", start_date: "2026-07-14", end_date: null, round_trip: false,
    scheduled_end_date: "2026-07-14", node_count: 0, created_by: 1, owner_username: "a",
    team_id: null, team_name: null, can_edit: true, nodes: [], legs: [], attachments: [],
    total_distance_m: 0, total_duration_s: 0, ...over,
  } as RouteDetail;
}

beforeEach(() => {
  MockEventSource.instances = [];
  vi.stubGlobal("EventSource", MockEventSource);
});
afterEach(() => vi.unstubAllGlobals());

describe("useRouteEvents", () => {
  it("opens a stream for the route and closes on unmount", () => {
    const qc = new QueryClient();
    const { unmount } = renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });
    expect(MockEventSource.instances).toHaveLength(1);
    expect(MockEventSource.instances[0].url).toBe("/api/routes/1/events");
    unmount();
    expect(MockEventSource.instances[0].closed).toBe(true);
  });

  it("merges an update but preserves the viewer's own can_edit and attachments", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ can_edit: false, attachments: [{ id: 9 } as never] }));
    renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });

    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({
        type: "update", client_id: "other",
        route: detail({ node_count: 3, can_edit: true, attachments: [] }),
      }));
    });

    const cached = qc.getQueryData<RouteDetail>(["routes", 1])!;
    expect(cached.node_count).toBe(3);       // remote change applied
    expect(cached.can_edit).toBe(false);     // own permission preserved
    expect(cached.attachments).toHaveLength(1); // own attachments preserved
  });

  it("does not trust the broadcast can_edit when there is no prior cache entry", () => {
    // An update racing ahead of the initial REST fetch: the broadcast carries the
    // mutating editor's can_edit=true, which must NOT flash on a non-team viewer.
    const qc = new QueryClient();
    renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });

    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({
        type: "update", client_id: "other",
        route: detail({ node_count: 3, can_edit: true, attachments: [] }),
      }));
    });

    const cached = qc.getQueryData<RouteDetail>(["routes", 1])!;
    expect(cached.node_count).toBe(3);   // itinerary still applied
    expect(cached.can_edit).toBe(false); // forced safe until the refetch settles truth
  });

  it("ignores its own echo", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ node_count: 0 }));
    renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });

    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({
        type: "update", client_id: clientId, route: detail({ node_count: 99 }),
      }));
    });

    expect(qc.getQueryData<RouteDetail>(["routes", 1])!.node_count).toBe(0);
  });

  it("flush after suspension invalidates instead of applying stale payload", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ node_count: 0 }));
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { rerender } = renderHook(
      ({ s }: { s: boolean }) => useRouteEvents(1, { suspended: s }),
      { wrapper: wrapper(qc), initialProps: { s: true } },
    );

    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({ type: "update", client_id: "o", route: detail({ node_count: 1 }) }));
      MockEventSource.instances[0].emit(JSON.stringify({ type: "update", client_id: "o", route: detail({ node_count: 2 }) }));
    });
    expect(qc.getQueryData<RouteDetail>(["routes", 1])!.node_count).toBe(0); // buffered, not applied
    spy.mockClear();

    act(() => rerender({ s: false }));
    expect(qc.getQueryData<RouteDetail>(["routes", 1])!.node_count).toBe(0); // stale payload dropped
    expect(spy).toHaveBeenCalledWith({ queryKey: ["routes", 1] });
  });

  it("live update keeps prev.share", () => {
    const qc = new QueryClient();
    const share = { token: "t" } as never;
    qc.setQueryData(["routes", 1], detail({ share }));
    renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });
    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({
        type: "update", client_id: "other", route: detail({ node_count: 3, share: null }),
      }));
    });
    const cached = qc.getQueryData<RouteDetail>(["routes", 1])!;
    expect(cached.node_count).toBe(3);
    expect(cached.share).toBe(share);
  });

  it("clears the cache and calls onDeleted on a deleted event", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail());
    const onDeleted = vi.fn();
    renderHook(() => useRouteEvents(1, { onDeleted }), { wrapper: wrapper(qc) });

    act(() => {
      MockEventSource.instances[0].emit(JSON.stringify({ type: "deleted", client_id: "o", route: null }));
    });

    expect(qc.getQueryData(["routes", 1])).toBeUndefined();
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it("invalidates the route detail on every open, including the first", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const detailKey = (c: unknown[]) =>
      JSON.stringify((c[0] as { queryKey?: unknown })?.queryKey) === JSON.stringify(["routes", 1]);
    renderHook(() => useRouteEvents(1), { wrapper: wrapper(qc) });
    const es = MockEventSource.instances[0];

    act(() => es.open());   // first open — reconciles
    expect(spy.mock.calls.filter(detailKey)).toHaveLength(1);

    act(() => es.open());   // reconnect — reconciles again
    expect(spy.mock.calls.filter(detailKey)).toHaveLength(2);
  });

  describe("when the files changed", () => {
    const changed = (client_id: string) => JSON.stringify({ type: "files", client_id, route: null });
    function open(suspended = false) {
      const qc = new QueryClient();
      const before = detail({ attachments: [{ id: 9 } as never] });
      qc.setQueryData(["routes", 1], before);
      const { rerender } = renderHook(
        ({ s }: { s: boolean }) => useRouteEvents(1, { suspended: s }),
        { wrapper: wrapper(qc), initialProps: { s: suspended } },
      );
      return { rerender, before, stale: () => qc.getQueryState(["routes", 1])!.isInvalidated, data: () => qc.getQueryData(["routes", 1]) };
    }

    it("fetches the route again, and leaves what is shown alone until then", () => {
      const { stale, data, before } = open();
      act(() => MockEventSource.instances[0].emit(changed("other")));
      expect(stale()).toBe(true);
      expect(data()).toBe(before);
    });

    it("ignores its own echo", () => {
      const { stale } = open();
      act(() => MockEventSource.instances[0].emit(changed(clientId)));
      expect(stale()).toBe(false);
    });

    it("waits until an edit is done", () => {
      const { stale, rerender } = open(true);
      act(() => MockEventSource.instances[0].emit(changed("other")));
      expect(stale()).toBe(false);
      act(() => rerender({ s: false }));
      expect(stale()).toBe(true);
    });
  });

  it("drops a buffered update when routeId changes while suspended (no cross-route clobber)", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ id: 1, node_count: 0 }));
    qc.setQueryData(["routes", 2], detail({ id: 2, node_count: 5 }));
    const { rerender } = renderHook(
      ({ id, s }: { id: number; s: boolean }) => useRouteEvents(id, { suspended: s }),
      { wrapper: wrapper(qc), initialProps: { id: 1, s: true } },
    );

    act(() => MockEventSource.instances[0].emit(
      JSON.stringify({ type: "update", client_id: "o", route: detail({ id: 1, node_count: 9 }) }),
    ));
    // switch route AND lift suspension in a SINGLE commit — the ordering race
    act(() => rerender({ id: 2, s: false }));

    const r2 = qc.getQueryData<RouteDetail>(["routes", 2])!;
    expect(r2.id).toBe(2);
    expect(r2.node_count).toBe(5);
  });

  it("does not resurrect a deleted route from a buffered update", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ id: 1, node_count: 0 }));
    const { rerender } = renderHook(
      ({ s }: { s: boolean }) => useRouteEvents(1, { suspended: s }),
      { wrapper: wrapper(qc), initialProps: { s: true } },
    );
    const es = MockEventSource.instances[0];
    act(() => es.emit(JSON.stringify({ type: "update", client_id: "o", route: detail({ id: 1, node_count: 9 }) })));
    act(() => es.emit(JSON.stringify({ type: "deleted", client_id: "o", route: null })));
    act(() => rerender({ s: false }));   // unsuspend — the buffered update must NOT come back
    expect(qc.getQueryData(["routes", 1])).toBeUndefined();
  });

  it("discards an unflushed buffer once you navigate away, even if you return", () => {
    const qc = new QueryClient();
    qc.setQueryData(["routes", 1], detail({ id: 1, node_count: 0 }));
    qc.setQueryData(["routes", 2], detail({ id: 2, node_count: 5 }));
    const { rerender } = renderHook(
      ({ id, s }: { id: number; s: boolean }) => useRouteEvents(id, { suspended: s }),
      { wrapper: wrapper(qc), initialProps: { id: 1, s: true } },
    );
    act(() => MockEventSource.instances[0].emit(
      JSON.stringify({ type: "update", client_id: "o", route: detail({ id: 1, node_count: 9 }) }),
    ));
    act(() => rerender({ id: 2, s: true }));   // leave route 1 (still suspended) → buffer dropped
    act(() => rerender({ id: 1, s: false }));  // return to route 1, unsuspended
    expect(qc.getQueryData<RouteDetail>(["routes", 1])!.node_count).toBe(0);
  });
});
