import type { Poi, RouteDetail } from "../types/api";
import { groupNodesByDay } from "./routeDays";

export type StopState = "done" | "now" | "ahead" | "unavailable";

const NONE: ReadonlySet<number> = new Set();

/** The state of every stop, for its plate in the itinerary and on the map.
 *
 * "Now" is as precise as the data: stops have a day and no time, so every stop
 * of today is "now". So is the stay you sleep at tonight, whose own day can lie
 * in the past. Outside the route's dates nothing is "now". */
export function stopStates(route: RouteDetail, today: string, missingPoiIds: ReadonlySet<number> = NONE): Map<number, StopState> {
  const states = new Map<number, StopState>();
  for (const { dayKey, nodes } of groupNodesByDay(route)) {
    for (const n of nodes) {
      const sleepingHere = n.kind === "stay" && n.depart_date != null && dayKey <= today && today < n.depart_date;
      if (dayKey < today && !sleepingHere) states.set(n.id, "done");
      else if (n.poi_id != null && missingPoiIds.has(n.poi_id)) states.set(n.id, "unavailable");
      else states.set(n.id, dayKey <= today ? "now" : "ahead");
    }
  }
  return states;
}

/** The places the route still links to that are no longer in the list. `null`
 * while the list has not loaded: an unknown place is not a deleted one. */
export function missingPlaces(route: RouteDetail, pois: Poi[] | null): ReadonlySet<number> {
  if (!pois) return NONE;
  const known = new Set(pois.map((p) => p.id));
  return new Set(route.nodes.flatMap((n) => (n.poi_id != null && !known.has(n.poi_id) ? [n.poi_id] : [])));
}
