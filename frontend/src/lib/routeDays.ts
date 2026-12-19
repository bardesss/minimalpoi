import type { RouteDetail, RouteLeg, RouteNode } from "../types/api";
import { formatDayLabel } from "./formatDayLabel";

export interface DayGroup {
  dayKey: string;               // ISO date, e.g. "2026-07-16"
  driving_distance_m: number;   // 0 when the day has no inbound legs
  driving_duration_s: number;
  nodes: RouteNode[];
}

/** ISO date + n days, built from date parts so a UTC-midnight parse can't shift
 * the day (mirrors formatDayLabel.ts). */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

/** Whole calendar days from `a` to `b` (b - a). UTC for both endpoints, so the
 * subtraction is an exact day count with no DST/timezone drift. */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

export interface StayCover { node: RouteNode; night: number; nights: number }

/** The stay covering `dayKey` as a later night (after its arrive day, before its
 * depart/travel day) — so a quiet middle day can say where you're sleeping. */
export function stayCovering(nodes: RouteNode[], dayKey: string): StayCover | null {
  for (const n of nodes) {
    if (n.kind !== "stay" || !n.arrive_date || !n.depart_date) continue;
    if (n.arrive_date < dayKey && dayKey < n.depart_date) {
      return { node: n, night: daysBetween(n.arrive_date, dayKey) + 1, nights: daysBetween(n.arrive_date, n.depart_date) };
    }
  }
  return null;
}

/** The stops to show on the map for day `index`: its own, with the last stop
 * before it, where its drive starts. The first day starts at the route's start
 * and the last day runs to its end, when `nodes` has them. A day without stops shows where you sleep,
 * or else that earlier stop, so choosing a day always has something to frame. */
export function nodesToFrame(nodes: RouteNode[], groups: DayGroup[], index: number): RouteNode[] {
  const own = groups[index].nodes;
  const cover = own.length === 0 ? stayCovering(nodes, groups[index].dayKey) : null;
  const before = index === 0
    ? nodes.find((n) => n.role === "start")
    : cover?.node ?? groups.slice(0, index).flatMap((g) => g.nodes).slice(-1)[0];
  const after = index === groups.length - 1 ? nodes.find((n) => n.role === "end") : undefined;
  return [...(before ? [before] : []), ...own, ...(after ? [after] : [])];
}

/** The place a day is "about": the stay you arrive at, else the stay you're
 * already based in, else the day's last stop. Null when the day has none.
 * Naming a day after its place is what turns a list of stops into an
 * itinerary; `nodes` is the whole route, since a quiet middle day has to look
 * past its own group to find the stay it sits inside. */
export function dayAnchorName(nodes: RouteNode[], group: DayGroup): string | null {
  const arriving = group.nodes.find((n) => n.kind === "stay" && n.arrive_date === group.dayKey);
  if (arriving) return arriving.name;
  const cover = stayCovering(nodes, group.dayKey);
  if (cover) return cover.node.name;
  return group.nodes[group.nodes.length - 1]?.name ?? null;
}

/**
 * Group itinerary nodes by calendar day. A stay emits a day-group for EVERY day
 * in its arrive→depart span (including empty middle days, so they can receive
 * stops). A following stop lands on `baseArrive + clamp(day_offset ?? span)` —
 * `null` means the departure/travel day, matching legacy behavior. A node's
 * inbound leg counts toward the day of the node it drives into; the first node
 * has no inbound leg. A stay's departure day coincides with the next stay's
 * arrival day, so they share a group (the travel day).
 *
 * `group_nodes_by_day` in `backend/app/routing/days.py` is a port of the day
 * assignment below (without the driving totals, which only this UI needs), used
 * to forecast each day at its first stop. The two MUST STAY IN STEP: a day the
 * backend groups differently is weather for the wrong place, or a date no day
 * card here asks for. Change one, change the other;
 * `test_day_groups_match_the_frontend_fixture` in `backend/tests/test_weather.py`
 * runs this file's test fixture through the Python side to catch the drift.
 */
export function groupNodesByDay(route: RouteDetail): DayGroup[] {
  const legByPair = new Map<string, RouteDetail["legs"][number]>();
  for (const l of route.legs) legByPair.set(`${l.from_node_id}:${l.to_node_id}`, l);

  const order: DayGroup[] = [];
  const byKey = new Map<string, DayGroup>();
  const ensureDay = (key: string): DayGroup => {
    let g = byKey.get(key);
    if (!g) {
      g = { dayKey: key, driving_distance_m: 0, driving_duration_s: 0, nodes: [] };
      byKey.set(key, g);
      order.push(g);
    }
    return g;
  };

  let cursor = route.start_date;
  let baseArrive = route.start_date;
  let baseSpan = 0;
  let prev: RouteNode | null = null;

  for (const node of route.nodes) {
    let targetKey: string;
    if (node.kind === "stay") {
      const arrive = node.arrive_date ?? cursor;
      const nights = node.nights ?? 0;
      const depart = node.depart_date ?? addDays(arrive, nights);
      const span = Math.max(0, daysBetween(arrive, depart));
      ensureDay(arrive).nodes.push(node);
      for (let d = 1; d <= span; d++) ensureDay(addDays(arrive, d));
      baseArrive = arrive;
      baseSpan = span;
      cursor = depart;
      targetKey = arrive;
    } else {
      const eff = node.day_offset == null ? baseSpan : clamp(node.day_offset, 0, baseSpan);
      targetKey = addDays(baseArrive, eff);
      ensureDay(targetKey).nodes.push(node);
    }

    const inbound = prev ? legByPair.get(`${prev.id}:${node.id}`) : undefined;
    if (inbound) {
      const g = byKey.get(targetKey)!;
      g.driving_distance_m += inbound.distance_m;
      g.driving_duration_s += inbound.duration_s;
    }
    prev = node;
  }

  return order;
}

/** The leg that drives into each node, by node id, in route order. This covers
 * the drive from the start to the first stop and the drive to the end. A node
 * nothing drives into, or whose leg is missing, has no entry. Neither has the
 * end of a round trip without stops: that "drive" goes nowhere. */
export function inboundLegs(route: RouteDetail): Map<number, RouteLeg> {
  const legByPair = new Map(route.legs.map((l) => [`${l.from_node_id}:${l.to_node_id}`, l]));
  const inbound = new Map<number, RouteLeg>();
  route.nodes.forEach((node, i) => {
    const prev = route.nodes[i - 1];
    const leg = prev && legByPair.get(`${prev.id}:${node.id}`);
    if (!leg) return;
    if (prev.role === "start" && node.role === "end" && leg.distance_m === 0) return;
    inbound.set(node.id, leg);
  });
  return inbound;
}

/** The itinerary's day cards: the route's own stops by day, without the pinned
 * start and end. The drive from the start counts on the first day and the drive
 * to the end on the last, so the days add up to the route total. A route
 * without stops has no days, also when it has a start and an end. */
export function itineraryDays(route: RouteDetail): DayGroup[] {
  const stops = route.nodes.filter((n) => n.role == null);
  const days = groupNodesByDay({ ...route, nodes: stops });
  if (days.length === 0) return days;

  const inbound = inboundLegs(route);
  const end = route.nodes.find((n) => n.role === "end");
  const count = (day: DayGroup, leg: RouteLeg | undefined) => {
    if (!leg) return;
    day.driving_distance_m += leg.distance_m;
    day.driving_duration_s += leg.duration_s;
  };
  // `groupNodesByDay` saw nothing before the first stop, so its leg is new here.
  count(days[0], inbound.get(stops[0].id));
  if (end) count(days[days.length - 1], inbound.get(end.id));
  return days;
}

/** Each node's day-group index, so the map can colour points/segments the same
 * as the itinerary's day cards. A multi-day stay appears in several groups; its
 * first (arrival-day) group wins. */
export function dayIndexByNode(route: RouteDetail): Map<number, number> {
  const m = new Map<number, number>();
  groupNodesByDay(route).forEach((g, i) => g.nodes.forEach((n) => { if (!m.has(n.id)) m.set(n.id, i); }));
  return m;
}

/** Base stay (arrival date + span in days) governing list position `pos`,
 * ignoring the node with id `ignoreId`. Walks position order up to `pos`. */
function baseStayAt(route: RouteDetail, pos: number, ignoreId: number): { arrive: string; span: number } {
  let arrive = route.start_date;
  let span = 0;
  const ordered = [...route.nodes].filter((n) => n.id !== ignoreId).sort((a, b) => a.position - b.position);
  for (const n of ordered) {
    if (n.position >= pos) break;
    if (n.kind === "stay") {
      const a = n.arrive_date ?? arrive;
      const d = n.depart_date ?? addDays(a, n.nights ?? 0);
      arrive = a;
      span = Math.max(0, daysBetween(a, d));
    }
  }
  return { arrive, span };
}

/** The day a stop or stay added at list `position` (null: at the end) lands on
 * when it carries no `day_offset`: the day you leave the stay before it. */
export function dayForInsert(route: RouteDetail, position: number | null): string {
  const { arrive, span } = baseStayAt(route, position ?? Infinity, -1);
  return addDays(arrive, span);
}

/** The stop that `after` has and `before` did not. A teammate may have added
 * one too; ours was answered last, so it has the highest id. */
export function addedStop(before: RouteDetail | undefined, after: RouteDetail): RouteNode | undefined {
  const known = new Set(before?.nodes.map((n) => n.id));
  return after.nodes.filter((n) => n.role == null && !known.has(n.id)).sort((a, b) => b.id - a.id)[0];
}

/** What adding a stop did, read from the server's answer, so the day and the
 * number are the ones the itinerary shows. Null when nothing was added. */
export function describeAdded(before: RouteDetail, after: RouteDetail, locale?: string): string | null {
  const middle = after.nodes.filter((n) => n.role == null);
  const added = addedStop(before, after);
  if (!added) return null;
  const day = groupNodesByDay({ ...after, nodes: middle }).find((g) => g.nodes.includes(added));
  if (!day) return null;
  return `Added ${added.name} to ${formatDayLabel(day.dayKey, locale)} as stop ${middle.indexOf(added) + 1}`;
}

/** Where to insert a new stop so it lands in day-group `groupIndex`: a list
 * position at the end of that day's block, and the matching `day_offset`.
 * Position and offset are derived together so they can never disagree. */
export function placeInDay(route: RouteDetail, groups: DayGroup[], groupIndex: number): { position: number; day_offset: number } {
  const target = groups[groupIndex];
  // Pinned start/end nodes carry a meaningless `position`, so only the middle
  // (role-less) nodes take part in the scan (mirrors computeInsertPosition).
  const nodes = route.nodes.filter((n) => n.role == null).sort((a, b) => a.position - b.position);

  // Anchor: last middle node (list order) on the target day or the nearest earlier day.
  let anchor: RouteNode | null = null;
  for (let k = groupIndex; k >= 0; k--) {
    const ns = groups[k].nodes.filter((n) => n.role == null);
    if (ns.length) { anchor = ns[ns.length - 1]; break; }
  }

  let position: number;
  if (!anchor) {
    position = nodes.length ? nodes[0].position - 1 : 1;
  } else {
    const i = nodes.findIndex((n) => n.id === anchor!.id);
    const next = nodes[i + 1];
    position = next ? (anchor.position + next.position) / 2 : anchor.position + 1;
  }

  const base = baseStayAt(route, position, -1);
  const day_offset = clamp(daysBetween(base.arrive, target.dayKey), 0, base.span);
  return { position, day_offset };
}

/** Where to drop an existing node so it lands in day-group `groupIndex`: a list
 * position at the end of that day's block and the matching `day_offset`, with the
 * dragged node itself excluded from the scan. Used when a node is dropped onto an
 * empty day, which has no sortable row of its own to anchor against. */
export function dropIntoDay(route: RouteDetail, groups: DayGroup[], groupIndex: number, draggedId: number): { position: number; day_offset: number } {
  const target = groups[groupIndex];
  // Only middle (role-less) nodes: pinned start/end positions are meaningless.
  const ordered = route.nodes.filter((n) => n.id !== draggedId && n.role == null).sort((a, b) => a.position - b.position);

  // Anchor: last node (excluding the dragged one) on the target day or the
  // nearest earlier day.
  let anchor: RouteNode | null = null;
  for (let k = groupIndex; k >= 0; k--) {
    const ns = groups[k].nodes.filter((n) => n.id !== draggedId && n.role == null);
    if (ns.length) { anchor = ns[ns.length - 1]; break; }
  }

  let position: number;
  if (!anchor) {
    position = ordered.length ? ordered[0].position - 1 : 1;
  } else {
    const i = ordered.findIndex((n) => n.id === anchor!.id);
    const next = ordered[i + 1];
    position = next ? (anchor.position + next.position) / 2 : anchor.position + 1;
  }

  const base = baseStayAt(route, position, draggedId);
  const day_offset = clamp(daysBetween(base.arrive, target.dayKey), 0, base.span);
  return { position, day_offset };
}

/** New `day_offset` for a stop dragged to list `position` and dropped onto the
 * node `overId` (whose day is the target). Excludes the dragged node from the
 * base-stay scan so it doesn't count itself. */
export function dayOffsetForDrop(route: RouteDetail, groups: DayGroup[], overId: number, position: number, draggedId: number): number {
  const targetGroup = groups.find((g) => g.nodes.some((n) => n.id === overId));
  if (!targetGroup) return 0;
  const base = baseStayAt(route, position, draggedId);
  return clamp(daysBetween(base.arrive, targetGroup.dayKey), 0, base.span);
}
