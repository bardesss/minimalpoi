import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Category, DayForecast, Poi, RouteDetail, RouteNode, RouteNodeCreate, RouteNodeKind } from "../../types/api";
import { PLATE, routeDayColor, theme } from "../../theme";
import { useAddNode, useUpdateNode } from "../../queries/hooks";
import LegRow from "./LegRow";
import RouteNodeRow from "./RouteNodeRow";
import RouteAttachments from "./RouteAttachments";
import AddPlaceModal from "./AddPlaceModal";
import { DndContext, MouseSensor, TouchSensor, KeyboardSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { dayAnchorName, inboundLegs, itineraryDays, placeInDay, dayOffsetForDrop, dropIntoDay, stayCovering } from "../../lib/routeDays";
import { sortableCollision } from "../../lib/routeCollision";
import { formatDayLabel } from "../../lib/formatDayLabel";
import DayHeader from "./DayHeader";
import { isDayPassed } from "../../lib/dayState";
import { useToday } from "../../lib/useToday";
import { dayWaypoints, hasDrive, hopWaypoints } from "../../lib/routeNav";
import NavigateModal from "./NavigateModal";
import SaveAsPlaceModal from "./SaveAsPlaceModal";
import { useIsCoarsePointer, useIsMobile } from "../../lib/useMediaQuery";
import { stopStates } from "../../lib/stopState";
import StopPlate, { LineColumn, RowCaption } from "./StopPlate";
import { DAY_STRIP_HEIGHT, activeDayFromScroll, isScrolledToBottom } from "../../lib/dayScrollspy";
import Button from "../ui/Button";
import SectionLabel from "../ui/SectionLabel";

const NO_POIS: Record<number, Poi> = {};
const NO_CATEGORIES: Category[] = [];
const NO_FORECASTS: Record<string, DayForecast> = {};

// How long a click-driven smooth scroll is given to arrive before the scrollspy
// starts reporting again. Only a backstop: a report for the clicked day clears
// the wait as soon as it lands, and this covers the case where the day can
// never reach the band (the last day of a short itinerary).
const SPY_SETTLE_MS = 1200;

// The itinerary's scroll container, which is also the scrollspy's root. The
// panel owns the class in both layouts: on desktop it is the sidebar column, on
// mobile the same panel inside the bottom sheet. `null` (no such ancestor, e.g.
// a bare unit-test render) means the viewport, which IntersectionObserver
// already treats as the default root.
const SCROLLER = ".poi-scroll";

const dayCardStyle = {
  marginBottom: theme.space.xxl,
  // A day scrolled to from the strip stops below it: the strip is sticky.
  scrollMarginTop: DAY_STRIP_HEIGHT,
} as const;

// Where a dragged stop lands at the end of a day: the whole of an empty day, or
// the add buttons under the stops of another. Without it a stop can only be
// dropped on another stop. Highlights while a drag hovers it.
function DayDropZone({ id, flush = false, children }: { id: string; /** No room of its own beside its content. */ flush?: boolean; children?: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        borderRadius: theme.radius.input,
        border: `1.5px dashed ${isOver ? theme.color.ink : "transparent"}`,
        background: isOver ? theme.color.rail : "transparent",
        padding: flush ? 0 : "8px 10px",
        marginTop: flush ? 0 : theme.space.sm,
        transition: "background .12s, border-color .12s",
      }}
    >
      {children}
    </div>
  );
}

/** Fractional position for a node dragged from `fromIndex` to `toIndex`.
 * Computed against the list with the dragged node removed, so `toIndex` refers
 * to the slot among the remaining nodes. Returns null when nothing moves. */
export function computeDropPosition(nodes: RouteNode[], fromIndex: number, toIndex: number): number | null {
  if (fromIndex === toIndex) return null;
  const rest = nodes.filter((_, i) => i !== fromIndex);
  const before = rest[toIndex - 1];
  const after = rest[toIndex];
  if (!before) return after.position - 1;        // dropped at the very top
  if (!after) return before.position + 1;         // dropped at the very bottom
  return (before.position + after.position) / 2;  // between two neighbours
}

export default function RouteTimeline({
  route,
  canEdit,
  onHoverNode,
  onInteractingChange,
  poiById = NO_POIS,
  categories = NO_CATEGORIES,
  forecastByDay = NO_FORECASTS,
  focusDayKey = null,
  focusTick = 0,
  onVisibleDayChange,
  missingPoiIds,
}: {
  route: RouteDetail;
  canEdit: boolean;
  onHoverNode?: (id: number | null) => void;
  onInteractingChange?: (active: boolean) => void;
  /** The day chosen in the day tabs, scrolled into view and force-expanded.
   * `null` (the default, and what the public share view passes) leaves the
   * itinerary exactly as it was. */
  focusDayKey?: string | null;
  /** Bumped on every chip click, so clicking the day the chips already show
   * (after the scrollspy moved the highlight away from it) scrolls there again
   * instead of being swallowed as an unchanged `focusDayKey`. */
  focusTick?: number;
  /** Called with the day currently under the top of the itinerary as the user
   * scrolls. Omitted (the public share view) switches the scrollspy off
   * entirely: no observer is created. The caller is expected to use this for
   * the chip highlight ONLY — it fires on every scroll, so anything that moves
   * the map camera must stay on `focusDayKey`. */
  onVisibleDayChange?: (dayKey: string) => void;
  /** Saved places by id, for the stops that link to one. The public share view
   * has no places, so it passes nothing and the rows render bare. */
  poiById?: Record<number, Poi>;
  categories?: Category[];
  /** Forecasts keyed by `dayKey` (ISO date). Only the days a stay covers are
   * in here; the public share view and the weather-off state pass nothing, so
   * every header renders exactly as it did before. */
  forecastByDay?: Record<string, DayForecast>;
  /** Places the route links to that were deleted. Needs a stable identity. */
  missingPoiIds?: ReadonlySet<number>;
}) {
  const isMobile = useIsMobile();
  const isCoarse = useIsCoarsePointer();
  // The width of the rows' grip, kept free in every row of an editable route.
  const gutter = canEdit ? (isMobile || isCoarse ? 44 : 26) : 0;
  const nodes = route.nodes;
  const inboundLegByNode = useMemo(() => inboundLegs(route), [route]);
  const startNode = nodes.find((n) => n.role === "start") ?? null;
  const endNode = nodes.find((n) => n.role === "end") ?? null;
  const middle = useMemo(() => nodes.filter((n) => n.role == null), [nodes]);
  const indexById = useMemo(() => new Map(middle.map((n, i) => [n.id, i])), [middle]);
  const dayGroups = useMemo(() => itineraryDays(route), [route]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const today = useToday();
  const states = useMemo(() => stopStates(route, today, missingPoiIds), [route, today, missingPoiIds]);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  // One modal serves both scopes: a whole day from its header, and a single hop
  // from a stop's row. Kept here rather than per row so only one can be open.
  const [nav, setNav] = useState<{ kind: "day"; gi: number } | { kind: "hop"; nodeId: number } | null>(null);
  // The ad-hoc stop whose "Save as place" form is open, if any.
  const [saveNode, setSaveNode] = useState<RouteNode | null>(null);

  const isExpanded = (dayKey: string) => overrides[dayKey] ?? !isDayPassed(dayKey, today);
  const toggleDay = (dayKey: string) => setOverrides((o) => ({ ...o, [dayKey]: !isExpanded(dayKey) }));

  // Day cards by dayKey, so a chip selection can scroll its card into view.
  const dayCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // The day a chip click is still scrolling towards, if any. While it is set the
  // scrollspy stays quiet: a smooth scroll crosses every day between here and
  // the target, and reporting those would flicker the chip highlight through all
  // of them on the way.
  const spyPendingRef = useRef<string | null>(null);

  // A chosen day opens even if it's a past day (collapsed by default) and
  // scrolls to the top of the panel. The card element exists whether or not the
  // day is expanded, so the scroll target is there on the same pass.
  useEffect(() => {
    if (!focusDayKey) return;
    setOverrides((o) => (o[focusDayKey] ? o : { ...o, [focusDayKey]: true }));
    spyPendingRef.current = focusDayKey;
    const settle = window.setTimeout(() => { spyPendingRef.current = null; }, SPY_SETTLE_MS);
    dayCardRefs.current[focusDayKey]?.scrollIntoView({ block: "start", behavior: "smooth" });
    return () => window.clearTimeout(settle);
  }, [focusDayKey, focusTick]);

  // Day keys in itinerary order, as a string so the scrollspy's effect doesn't
  // re-subscribe on every render that happens to rebuild `dayGroups`.
  const dayKeySig = useMemo(() => dayGroups.map((g) => g.dayKey).join(","), [dayGroups]);

  // The scrollspy: report the day the reader is on as they scroll the itinerary.
  //
  // The observer only answers "which day cards are on screen". Which of them
  // gets the chip is `activeDayFromScroll`, a pure function this feeds with the
  // cards' live offsets and whether the itinerary has run out of scroll — the
  // part worth testing without a DOM.
  //
  // Two deliberate gates, both about reporting only what the reader actually
  // did:
  //  - nothing is reported until the container has fired a real `scroll`. At
  //    rest that leaves the chips on Overview (the observer's first delivery
  //    arrives unasked, with day 1 already crossing the band), and on mobile it
  //    keeps a bottom-sheet drag out of it: a drag resizes and moves the sheet,
  //    which makes the observer fire, but it scrolls nothing. The band is
  //    anchored to the top of the container too, so a height change moves what
  //    is visible at the BOTTOM, not which card crosses the band.
  //  - nothing is reported while a click-driven scroll is in flight, except the
  //    day that click asked for.
  useEffect(() => {
    if (!onVisibleDayChange) return;
    if (typeof IntersectionObserver === "undefined") return;
    const keys = dayKeySig ? dayKeySig.split(",") : [];
    const cards = keys.map((k) => dayCardRefs.current[k]);
    const keyByCard = new Map<Element, string>();
    keys.forEach((k, i) => { const el = cards[i]; if (el) keyByCard.set(el, k); });
    if (keyByCard.size === 0) return;

    const crossing = new Set<string>();
    let scrolled = false;
    const root = cards.find((el) => el)?.closest(SCROLLER) ?? null;
    // A null root means the viewport, whose scroll position lives on the
    // document element rather than on an observer root.
    const scrollEl = root ?? document.scrollingElement;
    const scroller: EventTarget = root ?? window;
    const onScroll = () => { scrolled = true; };
    scroller.addEventListener("scroll", onScroll, { passive: true });

    // Read live, not from the entries: an entry's rect is from the moment that
    // card crossed, while the decision needs every on-screen card's offset as
    // it is now. A handful of getBoundingClientRect calls per scroll frame.
    const visibleDays = () => {
      const rootTop = root ? root.getBoundingClientRect().top : 0;
      return keys.flatMap((key) => {
        const el = crossing.has(key) ? dayCardRefs.current[key] : null;
        return el ? [{ key, top: el.getBoundingClientRect().top - rootTop }] : [];
      });
    };

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const key = keyByCard.get(entry.target);
        if (key == null) continue;
        if (entry.isIntersecting) crossing.add(key);
        else crossing.delete(key);
      }
      if (!scrolled) return;
      const next = activeDayFromScroll(visibleDays(), isScrolledToBottom(scrollEl));
      if (next == null) return;
      if (spyPendingRef.current != null) {
        if (next !== spyPendingRef.current) return;
        spyPendingRef.current = null;
      }
      onVisibleDayChange(next);
    }, { root, threshold: 0 });

    for (const el of keyByCard.keys()) observer.observe(el);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [dayKeySig, onVisibleDayChange]);

  // What each day's Navigate button opens; null for a day without a drive.
  const dayDrives = useMemo(
    () => dayGroups.map((_, gi) => {
      const pts = dayWaypoints(dayGroups, gi, { start: startNode, end: endNode });
      return hasDrive(pts) ? pts : null;
    }),
    [dayGroups, startNode, endNode],
  );

  // Resolved against the current nodes on every render, so a live update that
  // removes the day or the next stop collapses the target to null.
  const navView = useMemo(() => {
    if (!nav) return null;
    if (nav.kind === "day") {
      const group = dayGroups[nav.gi];
      const waypoints = dayDrives[nav.gi];
      return group && waypoints ? { title: formatDayLabel(group.dayKey), waypoints } : null;
    }
    const pts = hopWaypoints(nodes, nav.nodeId);
    if (pts.length === 0) return null;
    return { title: `${pts[0].name} → ${pts[1].name}`, waypoints: pts };
  }, [nav, dayGroups, dayDrives, nodes]);

  // Stable identity, so the memo-wrapped rows don't re-render on every parent
  // render (hovering one row re-renders the whole timeline).
  const navigateHop = useCallback((nodeId: number) => setNav({ kind: "hop", nodeId }), []);
  const openSaveAsPlace = useCallback((n: RouteNode) => setSaveNode(n), []);

  const addNode = useAddNode(route.id);
  const updateNode = useUpdateNode(route.id);

  // `addTarget` drives the single AddPlaceModal used for both the first-stop add
  // on an empty route (no day cards yet) and the per-day add, tagged with the
  // day and the kind.
  type AddTarget = { scope: "day"; gi: number; kind: RouteNodeKind } | { scope: "empty"; kind: RouteNodeKind };
  const [addTarget, setAddTarget] = useState<AddTarget | null>(null);

  // Tell the page when an edit surface (the add-place modal) is open, so live
  // sync can buffer remote changes instead of reshuffling under the modal.
  useEffect(() => {
    onInteractingChange?.(addTarget != null || nav != null || saveNode != null);
  }, [addTarget, nav, saveNode, onInteractingChange]);

  // A live update can remove the day, or the next stop, the modal is showing.
  useEffect(() => {
    if (nav && !navView) setNav(null);
  }, [nav, navView]);

  function submitDay(body: RouteNodeCreate, gi: number) {
    const { position, day_offset } = placeInDay(route, dayGroups, gi);
    // Stops belong to a specific day (day_offset); stays define their own span,
    // so they take a position only — matching the drag handler's rule.
    addNode.mutate(body.kind === "stay" ? { ...body, position } : { ...body, position, day_offset });
  }

  // Mouse: a small drag threshold, so clicks on the row's nested buttons still
  // fire. Touch: a press-and-hold delay with a movement tolerance, so a finger
  // swipe scrolls the sheet and only a deliberate hold on the grip starts a
  // reorder — this is what kills the "fat finger" accidental drags on mobile.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = middle.findIndex((n) => n.id === active.id);
    if (from === -1) return;
    const dragged = middle[from];

    // Dropped onto a day's own zone ("day:<index>") — land the node on that
    // day and expand it so the drop is visible.
    if (typeof over.id === "string" && over.id.startsWith("day:")) {
      const gi = Number(over.id.slice(4));
      const group = dayGroups[gi];
      if (!group) return;
      const { position, day_offset } = dropIntoDay(route, dayGroups, gi, dragged.id);
      updateNode.mutate({ nodeId: dragged.id, body: dragged.kind === "stop" ? { position, day_offset } : { position } });
      setOverrides((o) => ({ ...o, [group.dayKey]: true }));
      return;
    }

    const to = middle.findIndex((n) => n.id === over.id);
    if (to === -1) return;
    const pos = computeDropPosition(middle, from, to);
    if (pos == null) return;
    // Stops carry a day; recompute it for the drop target so day and order stay
    // consistent. Stays have no day_offset — move position only.
    if (dragged.kind === "stop") {
      const day_offset = dayOffsetForDrop(route, dayGroups, middle[to].id, pos, dragged.id);
      updateNode.mutate({ nodeId: dragged.id, body: { position: pos, day_offset } });
    } else {
      updateNode.mutate({ nodeId: dragged.id, body: { position: pos } });
    }
  }

  function submit(body: RouteNodeCreate) {
    addNode.mutate(body);
  }

  /** A row of the diagram without a stop of its own: what it holds lines up
   * with the stops' names, and the line can run past it. */
  function lineRow(children: ReactNode, { line = null, plate }: { line?: string | null; plate?: { before: string | null; after: string | null; el: ReactNode } } = {}) {
    return (
      <div style={{ display: "flex", gap: PLATE.gap, padding: `${theme.space.sm}px 0` }}>
        {gutter > 0 && <span aria-hidden style={{ flex: "none", width: gutter }} />}
        <LineColumn before={plate ? plate.before : line} after={plate ? plate.after : line} bleed={theme.space.sm}>{plate?.el}</LineColumn>
        <div style={{ flex: 1, minWidth: 0, alignSelf: "center" }}>{children}</div>
      </div>
    );
  }

  /** An empty day has its zone above the buttons already. */
  const addZone = (gi: number, hasStops: boolean, buttons: ReactNode) =>
    hasStops ? <DayDropZone id={`day:${gi}`} flush>{buttons}</DayDropZone> : buttons;

  // Start/end are pinned, display-only bookends of the itinerary: the start
  // rides at the top of the first day, the end at the bottom of the last day,
  // each with a clear "Starting point" / "Ending point" caption. They're edited
  // via the route form modal, not inline, so here they either render the row or
  // a muted hint. Both collapse to nothing when there's nothing to show
  // (read-only route with no endpoints set). `line` joins them to the stops of
  // their day; null when that day has none.
  const hint = (caption: string, text: string) => lineRow(<><RowCaption>{caption}</RowCaption><p style={{ margin: 0, fontSize: theme.text.small, color: theme.color.inkMuted }}>{text}</p></>);

  const startSlot = (line: string | null) => startNode ? (
    <RouteNodeRow node={startNode} routeId={route.id} canEdit={false} pinned onHover={onHoverNode} caption="Starting point" state={states.get(startNode.id)} lineAfter={line} gutter={gutter} ordered={canEdit && middle.length > 0 ? nodes : undefined} onNavigate={navigateHop} />
  ) : canEdit ? hint("Starting point", "No start set. Use Edit.") : null;

  // Round trip: the return to the start IS the last stop, so show it as a proper
  // pinned row (matching the start row) rather than a faint caption. The backend
  // mirrors the start onto an end node; fall back to a caption only if it isn't
  // there yet (e.g. no start set).
  const endName = route.round_trip ? `Return to ${startNode?.name ?? "start"}` : endNode?.name;
  const endSlot = (line: string | null) => endNode ? (
    <RouteNodeRow node={{ ...endNode, name: endName! }} routeId={route.id} canEdit={false} pinned onHover={onHoverNode} caption="Ending point" state={states.get(endNode.id)} lineBefore={line} gutter={gutter} />
  ) : route.round_trip ? lineRow(<><RowCaption>Ending point</RowCaption><p style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkSoft }}>{endName}</p></>)
    : canEdit ? hint("Ending point", "No end set. Use Edit.") : null;

  // The drive to the end, on the last day. A route without stops has no days,
  // and then this is the one drive from its start to its end.
  const endLeg = endNode ? inboundLegByNode.get(endNode.id) : undefined;
  const directLine = endLeg ? (isDayPassed(route.start_date, today) ? theme.color.live : routeDayColor(0)) : null;

  return (
    <div data-focus-id="itinerary" tabIndex={-1} role="group" aria-label="Itinerary">
      <SectionLabel>Itinerary</SectionLabel>
      <DndContext sensors={sensors} collisionDetection={sortableCollision} onDragEnd={onDragEnd}>
        <SortableContext items={middle.map((n) => n.id)} strategy={verticalListSortingStrategy}>
          {dayGroups.map((group, gi) => {
            const expanded = isExpanded(group.dayKey);
            const isPast = isDayPassed(group.dayKey, today);
            const cover = stayCovering(route.nodes, group.dayKey);
            // The route line through this day: green once travelled, otherwise
            // the day's own colour, as on the map.
            const line = isPast ? theme.color.live : routeDayColor(gi);
            const hasStops = group.nodes.length > 0;
            const isFirst = gi === 0;
            const isLast = gi === dayGroups.length - 1;
            return (
              <div
                key={group.dayKey}
                ref={(el) => { dayCardRefs.current[group.dayKey] = el; }}
                data-testid="day-card"
                style={dayCardStyle}
              >
                <DayHeader
                  label={formatDayLabel(group.dayKey)}
                  place={dayAnchorName(route.nodes, group)}
                  dayNumber={gi + 1}
                  distance_m={group.driving_distance_m}
                  duration_s={group.driving_duration_s}
                  collapsed={!expanded}
                  muted={isPast}
                  stopCount={group.nodes.length}
                  onToggle={() => toggleDay(group.dayKey)}
                  // Always the per-day picker; the OS share sheet is a row inside it.
                  onNavigate={dayDrives[gi] ? () => setNav({ kind: "day", gi }) : undefined}
                  color={line}
                  forecast={forecastByDay[group.dayKey]}
                />
                {expanded && isFirst && startSlot(hasStops ? line : null)}
                {expanded && cover && lineRow(
                  <p data-testid="stay-cover" style={{ margin: 0, fontSize: theme.text.small, color: theme.color.inkSoft, overflowWrap: "anywhere" }}>
                    Staying at <strong style={{ fontWeight: 700, color: theme.color.ink }}>{cover.node.name}</strong> (night {cover.night} of {cover.nights})
                  </p>,
                  { plate: {
                    before: null,
                    after: hasStops ? line : null,
                    el: <StopPlate label={String((indexById.get(cover.node.id) ?? 0) + 1)} state={states.get(cover.node.id) ?? "ahead"} stay />,
                  } },
                )}
                {!hasStops && expanded && lineRow(
                  <DayDropZone id={`day:${gi}`}>
                    {!cover && <p style={{ margin: 0, fontSize: theme.text.small, color: theme.color.inkMuted }}>No stops yet.</p>}
                  </DayDropZone>,
                )}
                {expanded && group.nodes.map((n, k) => {
                  const inbound = inboundLegByNode.get(n.id);
                  // Straight out of the stable map, so the memo-wrapped row
                  // sees the same object identity across parent renders.
                  const poi = n.poi_id != null ? poiById[n.poi_id] : undefined;
                  const joinedAbove = k > 0 || inbound != null || cover != null || (isFirst && startNode != null);
                  const joinedBelow = k < group.nodes.length - 1 || (isLast && endNode != null);
                  const files = route.attachments.filter((a) => a.node_id === n.id);
                  const category = poi?.category_id != null ? categoryById.get(poi.category_id) : undefined;
                  return (
                    <div key={n.id}>
                      {inbound && <LegRow leg={inbound} color={line} gutter={gutter} />}
                      <RouteNodeRow
                        node={n}
                        routeId={route.id}
                        canEdit={canEdit}
                        seq={(indexById.get(n.id) ?? 0) + 1}
                        state={states.get(n.id)}
                        lineBefore={joinedAbove ? line : null}
                        lineAfter={joinedBelow ? line : null}
                        gutter={gutter}
                        onHover={onHoverNode}
                        ordered={nodes}
                        onNavigate={navigateHop}
                        poi={poi}
                        category={category}
                        onSaveAsPlace={openSaveAsPlace}
                        fileNames={files.map((f) => f.filename).join("\n")}
                      >
                        <RouteAttachments
                          routeId={route.id}
                          nodeId={n.id}
                          attachments={files}
                          canEdit={canEdit}
                        />
                      </RouteNodeRow>
                    </div>
                  );
                })}
                {expanded && canEdit && lineRow(
                    addZone(gi, hasStops, <div style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md }}>
                      <Button
                        aria-label={`Add stop to ${formatDayLabel(group.dayKey)}`}
                        style={{ padding: isMobile ? "10px 14px" : "4px 10px", minHeight: isMobile ? 44 : undefined, fontSize: theme.text.small }}
                        onClick={() => setAddTarget({ scope: "day", gi, kind: "stop" })}
                      >
                        + Add stop
                      </Button>
                      {!group.nodes.some((n) => n.kind === "stay") && (
                        <Button
                          aria-label={`Add stay to ${formatDayLabel(group.dayKey)}`}
                          style={{ padding: isMobile ? "10px 14px" : "4px 10px", minHeight: isMobile ? 44 : undefined, fontSize: theme.text.small }}
                          onClick={() => setAddTarget({ scope: "day", gi, kind: "stay" })}
                        >
                          + Add stay
                        </Button>
                      )}
                    </div>),
                    { line: isLast && endNode && hasStops ? line : null },
                )}
                {expanded && isLast && endLeg && <LegRow leg={endLeg} color={line} gutter={gutter} />}
                {expanded && isLast && endSlot(hasStops || endLeg ? line : null)}
              </div>
            );
          })}
          {dayGroups.length === 0 && (
            <div data-testid="day-card" style={dayCardStyle}>
              {startSlot(directLine)}
              {lineRow(canEdit ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md }}>
                  <Button onClick={() => setAddTarget({ scope: "empty", kind: "stay" })}>+ Add stay</Button>
                  <Button onClick={() => setAddTarget({ scope: "empty", kind: "stop" })}>+ Add stop</Button>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkMuted }}>No stops yet.</p>
              ), { line: directLine })}
              {endLeg && directLine && <LegRow leg={endLeg} color={directLine} gutter={gutter} />}
              {endSlot(directLine)}
            </div>
          )}
        </SortableContext>
      </DndContext>

      {navView && (
        <NavigateModal title={navView.title} waypoints={navView.waypoints} onClose={() => setNav(null)} />
      )}

      {saveNode && (
        <SaveAsPlaceModal
          node={saveNode}
          categories={categories}
          onClose={() => setSaveNode(null)}
          onSaved={(poiId) => {
            updateNode.mutate({ nodeId: saveNode.id, body: { poi_id: poiId } });
            setSaveNode(null);
          }}
        />
      )}

      {addTarget && (
        <AddPlaceModal
          kind={addTarget.kind}
          dayLabel={addTarget.scope === "day" && dayGroups[addTarget.gi] ? formatDayLabel(dayGroups[addTarget.gi].dayKey) : undefined}
          onClose={() => setAddTarget(null)}
          onSubmit={(body) => {
            if (addTarget.scope === "day") submitDay(body, addTarget.gi);
            else submit(body);
            setAddTarget(null);
          }}
        />
      )}
    </div>
  );
}
