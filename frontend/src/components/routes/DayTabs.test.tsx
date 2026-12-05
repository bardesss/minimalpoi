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
});
