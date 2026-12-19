import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RouteTimeline from "./RouteTimeline";
import { ToastProvider } from "../Toast";
import { groupNodesByDay } from "../../lib/routeDays";
import type { RouteDetail, RouteNode } from "../../types/api";

vi.mock("../../lib/dayState", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/dayState")>();
  return { ...actual, todayIso: () => "2026-07-14" };
});

function stay(id: number, position: number, name: string, arrive: string, depart: string): RouteNode {
  return { id, kind: "stay", position, nights: 1, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: arrive, depart_date: depart, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null };
}

const route: RouteDetail = {
  id: 1, name: "CA", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17",
  node_count: 3, created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: false,
  nodes: [
    stay(1, 1, "Malibu", "2026-07-14", "2026-07-15"),
    stay(2, 2, "Ojai", "2026-07-15", "2026-07-16"),
    stay(3, 3, "Solvang", "2026-07-16", "2026-07-17"),
  ],
  legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};
const dayKeys = groupNodesByDay(route).map((g) => g.dayKey);

// jsdom has no IntersectionObserver. This stub records the observers the
// component creates and lets a test hand their callbacks whatever crossing it
// wants to simulate, which is the only way to drive a scrollspy in a DOM that
// never lays anything out. Kept local to this file: nothing else needs it.
type StubbedObserver = { callback: IntersectionObserverCallback; root: Element | Document | null; rootMargin: string; targets: Element[] };
const observers: StubbedObserver[] = [];
let originalObserver: typeof IntersectionObserver | undefined;

beforeEach(() => {
  observers.length = 0;
  originalObserver = globalThis.IntersectionObserver;
  class Stub implements IntersectionObserver {
    root: Element | Document | null;
    rootMargin: string;
    readonly thresholds: ReadonlyArray<number> = [0];
    targets: Element[] = [];
    constructor(public callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      this.root = (init?.root as Element | Document | null) ?? null;
      this.rootMargin = init?.rootMargin ?? "";
      observers.push(this);
    }
    observe(el: Element) { this.targets.push(el); }
    unobserve(el: Element) { this.targets = this.targets.filter((t) => t !== el); }
    disconnect() { this.targets = []; }
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }
  globalThis.IntersectionObserver = Stub as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  globalThis.IntersectionObserver = originalObserver as typeof IntersectionObserver;
});

/** Report `crossing` as the day cards now over the scrollspy's band, and every
 * other card as off it. */
function deliver(crossing: Element[]) {
  const observer = observers[observers.length - 1];
  const entries = observer.targets.map((target) => ({
    target,
    isIntersecting: crossing.includes(target),
  }) as unknown as IntersectionObserverEntry);
  act(() => { observer.callback(entries, observer as unknown as IntersectionObserver); });
}

/** jsdom lays nothing out, so every rect is 0x0 and every container looks
 * bottomed out. These give the scrollspy a geometry to read: `tops` are the day
 * cards' offsets from the top of the scroll container, in itinerary order.
 *
 * The numbers used below are the ones measured in a browser on a four-day
 * route. What the scrollspy makes OF a geometry is covered without a DOM in
 * `src/lib/dayScrollspy.test.ts`; these tests are about it reading the right
 * one and reporting at the right times. */
const rect = (top: number, height = 120) =>
  ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

function layout(scroller: Element, cards: Element[], tops: number[], { atBottom = false } = {}) {
  const scrollHeight = 1290;
  const clientHeight = 697;
  Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(scroller, "clientHeight", { configurable: true, value: clientHeight });
  Object.defineProperty(scroller, "scrollTop", { configurable: true, value: atBottom ? scrollHeight - clientHeight : 100 });
  scroller.getBoundingClientRect = () => rect(0, clientHeight);
  cards.forEach((card, i) => { card.getBoundingClientRect = () => rect(tops[i]); });
}

/** The itinerary inside the panel that scrolls it, so the scrollspy finds the
 * same root it finds in the app. */
function renderTimeline(props: Partial<React.ComponentProps<typeof RouteTimeline>> = {}) {
  const qc = new QueryClient();
  const view = render(
    <QueryClientProvider client={qc}><ToastProvider>
      <div className="poi-scroll">
        <RouteTimeline route={route} canEdit={false} {...props} />
      </div>
    </ToastProvider></QueryClientProvider>,
  );
  return { ...view, scroller: view.container.querySelector(".poi-scroll")! };
}

describe("RouteTimeline day scrollspy", () => {
  it("reports the day the reader has scrolled to", () => {
    const onVisibleDayChange = vi.fn();
    const { scroller } = renderTimeline({ onVisibleDayChange });
    const cards = screen.getAllByTestId("day-card");
    // Day 1 scrolled past, day 2 at the top of the view, 3 and 4 below it.
    layout(scroller, cards, [-347, 10, 309, 442]);

    fireEvent.scroll(scroller);
    deliver([cards[1], cards[2], cards[3]]);

    expect(onVisibleDayChange).toHaveBeenLastCalledWith(dayKeys[1]);
  });

  it("reports the deepest day on screen once the itinerary bottoms out", () => {
    const onVisibleDayChange = vi.fn();
    const { scroller } = renderTimeline({ onVisibleDayChange });
    const cards = screen.getAllByTestId("day-card");
    // Same screenful, but scrolled as far as the itinerary goes: days 3 and 4
    // are on screen with no scrolling left that could ever reach them.
    layout(scroller, cards, [-347, 10, 309, 442], { atBottom: true });

    fireEvent.scroll(scroller);
    deliver([cards[1], cards[2], cards[3]]);

    expect(onVisibleDayChange).toHaveBeenLastCalledWith(dayKeys[3]);
  });

  it("stays quiet until the itinerary is actually scrolled, so a mobile sheet drag can't move the chip", () => {
    const onVisibleDayChange = vi.fn();
    const { scroller } = renderTimeline({ onVisibleDayChange });
    const cards = screen.getAllByTestId("day-card");
    layout(scroller, cards, [-347, 10, 309, 442]);

    // Both the observer's unasked first delivery and the resize a sheet drag
    // causes arrive without the panel ever scrolling.
    deliver([cards[0]]);
    deliver([cards[2]]);

    expect(onVisibleDayChange).not.toHaveBeenCalled();
  });

  it("ignores the days a click-driven scroll passes, then resumes once it lands", () => {
    const onVisibleDayChange = vi.fn();
    // focusDayKey is the chip the user clicked: the smooth scroll towards it is
    // in flight for the rest of this test.
    const { scroller } = renderTimeline({ onVisibleDayChange, focusDayKey: dayKeys[2] });
    const cards = screen.getAllByTestId("day-card");
    // Each day in turn at the top of the view, as a smooth scroll passes it.
    layout(scroller, cards, [10, 10, 10, 10]);
    fireEvent.scroll(scroller);

    // Days passed on the way: reporting these is what flickers the highlight.
    deliver([cards[0]]);
    deliver([cards[1]]);
    expect(onVisibleDayChange).not.toHaveBeenCalled();

    // The clicked day arrives, and from here the reader is back in charge.
    deliver([cards[2]]);
    expect(onVisibleDayChange).toHaveBeenLastCalledWith(dayKeys[2]);
    deliver([cards[1]]);
    expect(onVisibleDayChange).toHaveBeenLastCalledWith(dayKeys[1]);
  });

  it("observes nothing without a callback, so the public share view is untouched", () => {
    renderTimeline();
    expect(observers).toHaveLength(0);
  });

  it("watches the day cards from the panel that scrolls them", () => {
    const { scroller } = renderTimeline({ onVisibleDayChange: vi.fn() });
    const observer = observers[observers.length - 1];
    expect(observer.root).toBe(scroller);
    expect(observer.targets).toEqual(screen.getAllByTestId("day-card"));
  });
});
