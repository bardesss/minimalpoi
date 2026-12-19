import { useEffect, useRef } from "react";
import type { RouteNode } from "../../types/api";
import { theme } from "../../theme";
import { formatDayLabel, formatDayParts } from "../../lib/formatDayLabel";
import { DAY_STRIP_HEIGHT } from "../../lib/dayScrollspy";
import { dayAnchorName, type DayGroup } from "../../lib/routeDays";
import { isDayPassed } from "../../lib/dayState";
import { useHorizontalWheel } from "../../lib/useHorizontalWheel";

const cell = {
  position: "relative",
  flex: "1 0 48px",
  height: DAY_STRIP_HEIGHT,
  padding: `0 ${theme.space.md}px`,
  border: "none",
  background: "none",
  fontFamily: theme.font.cond,
  fontWeight: 700,
  fontVariantNumeric: "tabular-nums",
  lineHeight: 1.2,
  textAlign: "center",
  whiteSpace: "nowrap",
  cursor: "pointer",
} as const;

/** The bar under the selected cell: light on the band, ink on today's yellow.
 * Inset, as an ink bar along the edge of the yellow would merge with the band. */
function SelectedBar({ color }: { color: string }) {
  return <span aria-hidden data-testid="day-selected" style={{ position: "absolute", left: 10, right: 10, bottom: 3, height: 3, background: color }} />;
}

/**
 * The day strip above the itinerary: an `Overview` cell plus one cell per day
 * with its weekday and date. Today's cell is platform yellow, whether or not it
 * is selected; outside the route's dates no cell is. The place a day is about is
 * in the cell's tooltip and accessible name, and in the day's own header.
 *
 * Deliberately NOT `role="tablist"`. These chips scroll the itinerary and
 * refocus the map; they don't swap panels, so tab semantics would overpromise
 * to a screen reader. Plain buttons with `aria-current` on the chosen one.
 *
 * The highlight tracks the itinerary both ways: a click scrolls to a day, and
 * scrolling to a day by hand highlights its chip (the caller's scrollspy feeds
 * `activeKey`). Only a click moves the map, which is why `onSelect` and
 * `activeKey` are separate things to the caller rather than one value.
 */
export default function DayTabs({ groups, nodes, activeKey, onSelect, today }: {
  groups: DayGroup[];
  /** The whole route's nodes, for `dayAnchorName`'s stay-covering lookup. */
  nodes: RouteNode[];
  activeKey: string | null;
  onSelect: (key: string | null) => void;
  today: string;
}) {
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stripRef = useHorizontalWheel<HTMLDivElement>();

  // Open the strip on today, which on a long route can be far to the right. Only
  // the strip moves: scrollIntoView could also scroll the itinerary around it.
  const todayOnRoute = groups.some((g) => g.dayKey === today) ? `${groups[0].dayKey} ${today}` : null;
  useEffect(() => {
    const strip = stripRef.current;
    const el = chipRefs.current[today];
    if (!todayOnRoute || !strip || !el) return;
    strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayOnRoute]);

  // The strip scrolls horizontally with its scrollbar hidden, so a chip the
  // caller made active — a keyboard jump, or the scrollspy as the reader moves
  // down the itinerary — can sit off-screen; pull it back into view.
  useEffect(() => {
    const el = activeKey == null ? null : chipRefs.current[activeKey];
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [activeKey]);

  return (
    <div
      ref={stripRef}
      data-testid="day-tabs"
      // `.no-scrollbar` hides the scrollbar (scrollbar-width: none plus the
      // webkit pseudo-element); the strip still scrolls. The cells fill it, so
      // `.ring-inside` keeps their focus ring from being clipped.
      className="no-scrollbar on-ink ring-inside"
      style={{
        position: "sticky",
        // Sticky counts from inside the panel's padding, so this cancels it.
        top: -theme.space.xl,
        zIndex: 2,
        display: "flex",
        overflowX: "auto",
        // Bleeds over the panel's 16px padding: a band runs edge to edge.
        margin: `0 -${theme.space.xl}px ${theme.space.lg}px`,
        background: theme.color.band,
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-current={activeKey == null ? "true" : undefined}
        style={{ ...cell, color: theme.color.onBand, fontSize: theme.text.small, padding: `0 ${theme.space.lg}px` }}
      >
        Overview
        {activeKey == null && <SelectedBar color={theme.color.onBand} />}
      </button>
      {groups.map((group, gi) => {
        const active = group.dayKey === activeKey;
        const isToday = group.dayKey === today;
        const name = dayAnchorName(nodes, group);
        const { weekday, day } = formatDayParts(group.dayKey);
        return (
          <button
            key={group.dayKey}
            ref={(el) => { chipRefs.current[group.dayKey] = el; }}
            type="button"
            onClick={() => onSelect(group.dayKey)}
            aria-current={active ? "true" : undefined}
            aria-label={[isToday && "Today", formatDayLabel(group.dayKey), `day ${gi + 1}`, name].filter(Boolean).join(", ")}
            title={name ?? undefined}
            data-testid="day-tab"
            className={isToday ? "on-platform" : undefined}
            style={{
              ...cell,
              color: isToday ? theme.color.onFill : isDayPassed(group.dayKey, today) ? theme.color.onBandMuted : theme.color.onBand,
              background: isToday ? theme.color.platform : "none",
            }}
          >
            <span style={{ display: "block", fontSize: theme.text.micro, letterSpacing: ".06em" }}>{weekday}</span>
            <span style={{ display: "block", fontSize: theme.text.lead }}>{day}</span>
            {active && <SelectedBar color={isToday ? theme.color.onFill : theme.color.onBand} />}
          </button>
        );
      })}
    </div>
  );
}
