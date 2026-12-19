import type { RouteDetail, RouteNode, RouteNodeCreate } from "../types/api";
import { daysBetween } from "./routeDays";
import { plural } from "./plural";

const middleOf = (nodes: RouteNode[]) => nodes.filter((n) => n.role == null);

/** The request that adds a removed stop again. */
export function nodeToCreate(node: RouteNode): RouteNodeCreate {
  return {
    kind: node.kind,
    ...(node.poi_id != null ? { poi_id: node.poi_id } : { name: node.name, lat: node.lat, lng: node.lng }),
    nights: node.nights,
    notes: node.notes,
    day_offset: node.day_offset ?? null,
    position: node.position,
  };
}

/** Where a removed stop goes back: its old position, or the gap right after
 * the stop that has taken that position since. */
export function restorePosition(nodes: RouteNode[], node: RouteNode): number {
  const taken = middleOf(nodes).map((n) => n.position).sort((a, b) => a - b);
  if (!taken.includes(node.position)) return node.position;
  const next = taken.find((p) => p > node.position);
  return next == null ? node.position + 1 : (node.position + next) / 2;
}

/** What removing a stop did to the rest, read from the two server answers. */
export function describeRemoval(before: RouteDetail | undefined, after: RouteDetail, node: RouteNode): string {
  const was = before ? middleOf(before.nodes) : [];
  const index = was.findIndex((n) => n.id === node.id);
  if (!before || index === -1) return `Removed ${node.name}.`;

  const parts = [`Removed stop ${index + 1}, ${node.name}.`];
  const rest = was.filter((n) => n.id !== node.id).map((n) => n.id);
  const onlyOurs = rest.join() === middleOf(after.nodes).map((n) => n.id).join();
  const later = was.length - index - 1;
  if (onlyOurs && later > 0) {
    parts.push(later === 1
      ? `Stop ${index + 2} is now ${index + 1}.`
      : `Stops ${index + 2} to ${was.length} are now ${index + 1} to ${was.length - 1}.`);
    const earlier = daysBetween(after.scheduled_end_date, before.scheduled_end_date);
    if (node.kind === "stay" && earlier > 0) parts.push(`Later days start ${plural(earlier, "day")} earlier.`);
  }
  return parts.join(" ");
}
