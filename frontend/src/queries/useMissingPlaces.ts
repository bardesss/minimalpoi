import { useEffect, useMemo } from "react";
import type { Poi, RouteDetail } from "../types/api";
import { missingPlaces } from "../lib/stopState";

const NONE: ReadonlySet<number> = new Set();

/** The places a route links to that were deleted.
 *
 * Only judged on a list of places at least as new as the route. When the route
 * is newer, an unknown place is more likely one a teammate has just added, so
 * this asks for a fresh list instead of calling it deleted. */
export function useMissingPlaces(
  route: { data?: RouteDetail; dataUpdatedAt: number },
  pois: { data?: Poi[]; dataUpdatedAt: number; refetch: () => unknown },
): ReadonlySet<number> {
  const stale = route.dataUpdatedAt > pois.dataUpdatedAt;
  const unknown = useMemo(() => (route.data ? missingPlaces(route.data, pois.data ?? null) : new Set<number>()), [route.data, pois.data]);
  const ask = stale && unknown.size > 0;
  const { refetch } = pois;
  useEffect(() => {
    if (ask) void refetch();
  }, [ask, route.dataUpdatedAt, refetch]);
  // One shared empty set: a new one would redraw the map for nothing.
  return stale || unknown.size === 0 ? NONE : unknown;
}
