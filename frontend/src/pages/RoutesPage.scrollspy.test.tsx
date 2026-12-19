import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RoutesPage from "./RoutesPage";
import { groupNodesByDay } from "../lib/routeDays";
import type { RouteDetail, RouteNode } from "../types/api";
import { ToastProvider } from "../components/Toast";

// What this file is for: the day chips now follow the itinerary's scroll, and
// the map must NOT. Scrolling may repaint the active chip; only a click may move
// the camera. RouteMap is stubbed so its `focusNodes` prop — the only thing that
// re-fits the camera — can be watched across a scroll.
function stay(id: number, position: number, name: string, arrive: string, depart: string): RouteNode {
  return { id, kind: "stay", position, nights: 1, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: arrive, depart_date: depart, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null };
}

const detail: RouteDetail = {
  id: 5, name: "CA trip", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17",
  node_count: 3, created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [
    stay(1, 1, "Malibu", "2026-07-14", "2026-07-15"),
    stay(2, 2, "Ojai", "2026-07-15", "2026-07-16"),
    stay(3, 3, "Solvang", "2026-07-16", "2026-07-17"),
  ],
  legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};
const dayKeys = groupNodesByDay(detail).map((g) => g.dayKey);

const mapProps: { current: Record<string, unknown> } = { current: {} };
vi.mock("../components/routes/RouteMap", () => ({
  default: (props: Record<string, unknown>) => {
    mapProps.current = props;
    return null;
  },
}));

vi.mock("../components/SettingsModal", () => ({ default: () => null }));

vi.mock("../queries/hooks", () => ({
  useRoutes: () => ({ data: [], isLoading: false }),
  useRoute: () => ({ data: detail, isLoading: false }),
  useRouteWeather: () => ({ data: undefined }),
  useSettings: () => ({ data: { map_tile_url: "", default_map_center_lat: 52, default_map_center_lng: 4, default_map_zoom: 11, routes_enabled: true } }),
  useTeams: () => ({ data: [] }),
  useCreateRoutePlan: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateRoutePlan: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSearchPlaces: () => ({ mutateAsync: vi.fn() }),
  usePlaceDraft: () => ({ mutateAsync: vi.fn() }),
  useCreatePoi: () => ({ mutateAsync: vi.fn() }),
  useCheckDuplicate: () => ({ mutateAsync: vi.fn() }),
  useAddNode: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateNode: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteNode: () => ({ mutate: vi.fn(), isPending: false }),
  usePois: () => ({ data: [] }),
  useCategories: () => ({ data: [] }),
  useUploadRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
  useVersion: () => ({ data: { update_available: false } }),
  useDeleteRoute: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, username: "admin", role: "admin" }, signOut: vi.fn() }),
}));

vi.mock("../queries/useRouteEvents", () => ({ useRouteEvents: () => {} }));

// jsdom has no IntersectionObserver; this stub lets the test drive the
// scrollspy's callback directly. Local to this file on purpose.
type StubbedObserver = { callback: IntersectionObserverCallback; targets: Element[] };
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

function deliver(crossing: Element[]) {
  const observer = observers[observers.length - 1];
  const entries = observer.targets.map((target) => ({
    target,
    isIntersecting: crossing.includes(target),
  }) as unknown as IntersectionObserverEntry);
  act(() => { observer.callback(entries, observer as unknown as IntersectionObserver); });
}

function renderPage() {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/routes/5"]}>
        <Routes>
          <Route path="/routes/:id" element={<RoutesPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
  const scroller = document.querySelector(".poi-scroll")!;
  return { scroller, cards: () => screen.getAllByTestId("day-card"), chips: () => screen.getAllByTestId("day-tab") };
}

describe("RoutesPage day chips and the map camera", () => {
  it("highlights the scrolled-to day without framing it on the map", () => {
    const { scroller, cards, chips } = renderPage();
    expect(mapProps.current.focusNodes).toBeNull();

    fireEvent.scroll(scroller);
    deliver([cards()[1]]);

    expect(chips()[1]).toHaveAttribute("aria-current", "true");
    // Still the whole route: a scroll is not a choice, so the camera is untouched.
    expect(mapProps.current.focusNodes).toBeNull();
  });

  it("leaves the camera on the clicked day while the reader scrolls elsewhere", () => {
    const { scroller, cards, chips } = renderPage();

    fireEvent.click(chips()[2]);
    const framed = mapProps.current.focusNodes;
    expect(framed).not.toBeNull();

    fireEvent.scroll(scroller);
    // The clicked day arrives first, which is what releases the scrollspy; then
    // the reader scrolls back up to day 1.
    deliver([cards()[2]]);
    deliver([cards()[0]]);

    expect(chips()[0]).toHaveAttribute("aria-current", "true");
    expect(chips()[2]).not.toHaveAttribute("aria-current");
    // Same array, not merely an equal one: RouteMap's fit effect never even saw
    // a changed prop, so there was nothing for it to re-fit.
    expect(mapProps.current.focusNodes).toBe(framed);
  });

  it("frames a day on the map when its chip is clicked", () => {
    const { chips } = renderPage();
    fireEvent.click(chips()[1]);
    const framed = mapProps.current.focusNodes as RouteNode[];
    expect(framed.map((n) => n.name)).toContain("Ojai");
    // Clicked again, the map is told again: the user may have panned away.
    const tick = mapProps.current.focusTick as number;
    fireEvent.click(chips()[1]);
    expect(mapProps.current.focusTick).toBe(tick + 1);
  });

  it("scrolls back to a clicked day even when the scrollspy moved the highlight off it", () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { scroller, cards, chips } = renderPage();
      fireEvent.click(chips()[2]);
      fireEvent.scroll(scroller);
      deliver([cards()[2]]);
      deliver([cards()[0]]);
      scrollIntoView.mockClear();

      // The chips show day 1, the chosen day is still day 3: clicking day 3
      // again has to scroll there rather than be read as "nothing changed".
      fireEvent.click(chips()[2]);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
      expect(chips()[2]).toHaveAttribute("aria-current", "true");
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("gives the map and the itinerary the same stop states", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 15, 12) });
    detail.nodes[2].poi_id = 99; // not in the list of places
    try {
      renderPage();
      expect([...(mapProps.current.states as Map<number, string>)]).toEqual([[1, "done"], [2, "now"], [3, "unavailable"]]);
      expect(screen.getByText("Place deleted")).toBeInTheDocument();
    } finally {
      detail.nodes[2].poi_id = null;
      vi.useRealTimers();
    }
  });

  it("names the day keys the chips and the cards agree on", () => {
    const { cards, chips } = renderPage();
    expect(chips()).toHaveLength(dayKeys.length);
    expect(cards()).toHaveLength(dayKeys.length);
  });
});
