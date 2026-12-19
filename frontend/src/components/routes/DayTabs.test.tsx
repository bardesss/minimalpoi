import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DayTabs from "./DayTabs";
import { groupNodesByDay } from "../../lib/routeDays";
import { theme } from "../../theme";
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

const yellow = () => screen.getAllByRole("button").filter((c) => c.style.background === hexToRgb(theme.color.platform)).map((c) => c.getAttribute("aria-label"));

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

  it("shows the weekday over the date", () => {
    renderTabs();
    expect(screen.getAllByTestId("day-tab").map((c) => [...c.children].slice(0, 2).map((x) => x.textContent))).toEqual([
      ["TUE", "14"], ["WED", "15"], ["THU", "16"], ["FRI", "17"],
    ]);
  });

  it("names the date, the day number and the place to a screen reader", () => {
    renderTabs();
    const names = screen.getAllByTestId("day-tab").map((c) => c.getAttribute("aria-label"));
    // The quiet middle day is still about where you're sleeping.
    expect(names.slice(0, 3)).toEqual(["TUE 14 JUL, day 1, Malibu", "WED 15 JUL, day 2, Malibu", "Today, THU 16 JUL, day 3, Ojai"]);
  });

  it("marks today, and only today, in platform yellow", () => {
    renderTabs({ activeKey: "2026-07-14" });
    expect(yellow()).toEqual(["Today, THU 16 JUL, day 3, Ojai"]);
    expect(screen.getAllByTestId("day-tab")[2].style.color).toBe(hexToRgb(theme.color.ink));
  });

  it.each(["2026-07-01", "2026-08-01"])("marks no day when today (%s) is outside the route", (today) => {
    renderTabs({ today });
    expect(yellow()).toEqual([]);
    expect(screen.queryByRole("button", { name: /today/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "true");
  });

  it("opens the strip on today without moving the itinerary", () => {
    const into = vi.spyOn(Element.prototype, "scrollIntoView");
    const left = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return this.getAttribute("aria-label")?.startsWith("Today") ? 700 : 0;
    });
    const { unmount } = renderTabs();
    expect(screen.getByTestId("day-tabs").scrollLeft).toBe(700);
    unmount();
    renderTabs({ today: "2026-08-01" });
    expect(screen.getByTestId("day-tabs").scrollLeft).toBe(0);
    expect(into).not.toHaveBeenCalled();
    into.mockRestore();
    left.mockRestore();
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

  it("mutes the days behind you", () => {
    renderTabs();
    const color = screen.getAllByTestId("day-tab").map((c) => c.style.color);
    expect(color[0]).toBe(hexToRgb(theme.color.onBandMuted));
    expect(color[3]).toBe(hexToRgb(theme.color.page));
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

  it("puts the bar under the selected cell only, readable on today's yellow too", () => {
    const bar = () => screen.getAllByTestId("day-selected").map((b) => [b.parentElement!.getAttribute("aria-label") ?? b.parentElement!.textContent, b.style.background]);
    const { unmount } = renderTabs();
    expect(bar()).toEqual([["Overview", hexToRgb(theme.color.page)]]);
    unmount();
    renderTabs({ activeKey: TODAY });
    expect(bar()).toEqual([["Today, THU 16 JUL, day 3, Ojai", hexToRgb(theme.color.ink)]]);
  });
});
