import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Poi, RouteDetail } from "../types/api";
import { useMissingPlaces } from "./useMissingPlaces";

const route = { nodes: [{ id: 1, poi_id: 7 }, { id: 2, poi_id: 8 }, { id: 3, poi_id: null }] } as RouteDetail;
const pois = [{ id: 7 }] as Poi[];
const run = (routeAt: number, poisAt: number, data: Poi[] | undefined) => {
  const refetch = vi.fn();
  const { result, rerender } = renderHook(() => useMissingPlaces({ data: route, dataUpdatedAt: routeAt }, { data, dataUpdatedAt: poisAt, refetch }));
  return { result, rerender, refetch };
};

describe("useMissingPlaces", () => {
  it("names a place that is gone from a list newer than the route", () => {
    const { result, refetch } = run(100, 200, pois);
    expect([...result.current]).toEqual([8]);
    expect(refetch).not.toHaveBeenCalled();
  });

  // A teammate adds a brand new place: the route arrives before our list has it.
  it("does not call a place deleted on an older list, and asks for a new one once", () => {
    const { result, rerender, refetch } = run(200, 100, pois);
    rerender();
    expect(result.current.size).toBe(0);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("keeps the same empty set when only one of the two is refreshed", () => {
    const refetch = vi.fn();
    const all = [{ id: 7 }, { id: 8 }] as Poi[];
    const { result, rerender } = renderHook(({ at }) => useMissingPlaces({ data: route, dataUpdatedAt: at }, { data: all, dataUpdatedAt: 150, refetch }), { initialProps: { at: 100 } });
    const first = result.current;
    rerender({ at: 200 });
    expect(result.current).toBe(first);
  });

  it("waits for the list to load", () => {
    const { result, refetch } = run(200, 0, undefined);
    expect(result.current.size).toBe(0);
    expect(refetch).not.toHaveBeenCalled();
  });
});
