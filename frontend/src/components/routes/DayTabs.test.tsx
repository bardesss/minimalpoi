import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DayTabs from "./DayTabs";
import { groupNodesByDay } from "../../lib/routeDays";
import { ROUTE_PASSED_COLOR, theme } from "../../theme";
import type { RouteDetail, RouteNode } from "../../types/api";

// jsdom normalises inline colours to rgb(); compare in that form.
const hexToRgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

function stay(id: number, position: number, name: string, arrive: string, depart: string, nights: number): RouteNode {
  return { id, kind: "stay", position, nights, notes: null, poi_id: null, name, lat: 0, lng: 0, arrive_date: arrive, depart_date: depart, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null };
}

// Malibu: 2 nights (14→16), so the 15th is a quiet middle day it still names.
// Ojai arrives on the 16th.
const route: RouteDetail = {
  id: 1, name: "CA", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-17",
  node_count: 2, created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [
    stay(1, 1, "Malibu", "2026-07-14", "2026-07-16", 2),
    stay(2, 2, "Ojai", "2026-07-16", "2026-07-17", 1),
  ],
  legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};

const groups = groupNodesByDay(route);           // 07-14, 07-15, 07-16, 07-17
const TODAY = "2026-07-16";                      // the 14th and 15th are past

function renderTabs(over: Partial<React.ComponentProps<typeof DayTabs>> = {}) {
  return render(
    <DayTabs groups={groups} nodes={route.nodes} activeKey={null} onSelect={() => {}} today={TODAY} {...over} />,
  );
}

// jsdom has no layout, so a strip is never wider than its box on its own.
// Fake the overflow the real strip has on a narrow panel.
function makeOverflowing(el: HTMLElement, scrollWidth = 900, clientWidth = 300) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
}

function wheel(el: HTMLElement, init: WheelEventInit) {
  const ev = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(ev);
  return ev;
}

describe("DayTabs", () => {
  it("renders an Overview chip plus one chip per day group", () => {
    renderTabs();
    expect(screen.getByRole("button", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getAllByTestId("day-tab")).toHaveLength(groups.length);
  });

  it("names a day after its stay", () => {
    renderTabs();
    const chips = screen.getAllByTestId("day-tab");
    expect(chips[0]).toHaveTextContent("Day 1");
    expect(chips[0]).toHaveTextContent("Malibu");
    // The quiet middle day is still about where you're sleeping.
    expect(chips[1]).toHaveTextContent("Malibu");
    expect(chips[2]).toHaveTextContent("Ojai");
  });

  it("truncates a long name", () => {
    const long = "Hotel With An Extremely Long Name";
    const longRoute = { ...route, nodes: [stay(1, 1, long, "2026-07-14", "2026-07-15", 1)] };
    render(
      <DayTabs groups={groupNodesByDay(longRoute)} nodes={longRoute.nodes} activeKey={null} onSelect={() => {}} today={TODAY} />,
    );
    expect(screen.queryByText(long)).not.toBeInTheDocument();
    expect(screen.getByText("Hotel With An Ext…")).toBeInTheDocument();
  });

  it("calls onSelect with the dayKey when a day chip is clicked", async () => {
    const onSelect = vi.fn();
    renderTabs({ onSelect });
    await userEvent.click(screen.getAllByTestId("day-tab")[2]);
    expect(onSelect).toHaveBeenCalledWith("2026-07-16");
  });

  it("calls onSelect with null when Overview is clicked", async () => {
    const onSelect = vi.fn();
    renderTabs({ onSelect, activeKey: "2026-07-16" });
    await userEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("marks the active chip with aria-current", () => {
    renderTabs({ activeKey: "2026-07-16" });
    const chips = screen.getAllByTestId("day-tab");
    expect(chips[2]).toHaveAttribute("aria-current", "true");
    expect(chips[0]).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("button", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("marks Overview as current when no day is chosen", () => {
    renderTabs();
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "true");
  });

  it("renders a past day's chip muted, with the passed colour dot", () => {
    renderTabs();
    const chips = screen.getAllByTestId("day-tab");
    const dots = screen.getAllByTestId("day-tab-dot");
    // 07-14 is before TODAY; 07-16 is not.
    expect(chips[0].style.color).toBe(hexToRgb(theme.color.textPlaceholder));
    expect(dots[0].style.background).toBe(hexToRgb(ROUTE_PASSED_COLOR));
    expect(chips[2].style.color).toBe(hexToRgb(theme.color.textBody));
    expect(dots[2].style.background).not.toBe(hexToRgb(ROUTE_PASSED_COLOR));
  });

  it("uses plain buttons, not tab semantics", () => {
    renderTabs();
    // The chips scroll and refocus; they don't swap panels, so no tablist.
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });
  describe("wheel scrolling", () => {
    it("turns a vertical wheel over the strip into sideways scrolling", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      const ev = wheel(strip, { deltaY: 120 });
      expect(strip.scrollLeft).toBe(120);
      expect(ev.defaultPrevented).toBe(true);
    });

    it("lets the wheel through at the end of the strip so the itinerary keeps scrolling", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      strip.scrollLeft = 600;                      // scrollWidth 900 - clientWidth 300
      const ev = wheel(strip, { deltaY: 120 });
      expect(strip.scrollLeft).toBe(600);
      expect(ev.defaultPrevented).toBe(false);
    });

    it("lets the wheel through a pixel short of the end, where rounded sizes leave it", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      strip.scrollLeft = 599;                      // a rounded pixel short of 600
      const ev = wheel(strip, { deltaY: 120 });
      expect(ev.defaultPrevented).toBe(false);
    });

    it("lets the wheel through at the start of the strip", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      const ev = wheel(strip, { deltaY: -120 });
      expect(strip.scrollLeft).toBe(0);
      expect(ev.defaultPrevented).toBe(false);
    });

    it("leaves a strip that fits alone", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip, 300, 300);
      const ev = wheel(strip, { deltaY: 120 });
      expect(ev.defaultPrevented).toBe(false);
    });

    it("leaves a sideways trackpad gesture to the browser", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      const ev = wheel(strip, { deltaX: 120, deltaY: 8 });
      expect(strip.scrollLeft).toBe(0);
      expect(ev.defaultPrevented).toBe(false);
    });

    it("leaves a pinch-zoom gesture alone", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      const ev = wheel(strip, { deltaY: 120, ctrlKey: true });
      expect(strip.scrollLeft).toBe(0);
      expect(ev.defaultPrevented).toBe(false);
    });

    it("scales a line-mode wheel so a notch moves more than a few pixels", () => {
      renderTabs();
      const strip = screen.getByTestId("day-tabs");
      makeOverflowing(strip);
      wheel(strip, { deltaY: 3, deltaMode: 1 });   // Firefox on Windows: 3 lines a notch
      expect(strip.scrollLeft).toBeGreaterThan(24);
    });
  });

  it("outlines the selected chip in ink and the others in the control edge", () => {
    const edge = `1px solid ${hexToRgb(theme.color.edge)}`;
    const ink = `1px solid ${hexToRgb(theme.color.ink)}`;
    const { unmount } = renderTabs();
    expect(screen.getByRole("button", { name: "Overview" }).style.border).toBe(ink);
    expect(screen.getAllByTestId("day-tab").map((t) => t.style.border)).toEqual(groups.map(() => edge));
    unmount();
    renderTabs({ activeKey: TODAY });
    expect(screen.getByRole("button", { name: "Overview" }).style.border).toBe(edge);
    expect(screen.getAllByTestId("day-tab").map((t) => t.style.border)).toEqual(groups.map((g) => (g.dayKey === TODAY ? ink : edge)));
  });
});
