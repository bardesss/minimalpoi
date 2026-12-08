import { useEffect, useRef } from "react";
import type { RouteNode } from "../../types/api";
import { ROUTE_PASSED_COLOR, routeDayColor, theme } from "../../theme";
import { dayAnchorName, type DayGroup } from "../../lib/routeDays";
import { isDayPassed } from "../../lib/dayState";

// Longest anchor name a chip shows before it gets an ellipsis. Long enough for
// most place names, short enough that one chip can't eat the whole strip.
const NAME_MAX = 18;

const truncate = (s: string) => (s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1)}…` : s);

// Pixels a wheel line stands for, for browsers that report lines instead.
const LINE_HEIGHT = 16;

// `scrollWidth` and `clientWidth` come back rounded while the real scroll range
// is fractional, so a strip scrolled to its end can read a pixel short of it.
// Without this slack the strip would keep swallowing the wheel there and the
// itinerary behind it would never scroll again.
const EDGE_SLACK = 1;

const chipBase = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  flex: "none",
  padding: "5px 11px",
  borderRadius: theme.radius.pill,
  fontFamily: theme.font.ui,
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
  whiteSpace: "nowrap",
} as const;

/**
 * The day selector above the itinerary: an `Overview` chip plus one chip per
 * day, each naming the place the day is about ("Day 2 · Malibu") rather than
 * its number alone.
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
  const stripRef = useRef<HTMLDivElement | null>(null);

  // A desktop mouse only has a vertical wheel, and the strip's scrollbar is
  // hidden, so without this there is no way to reach the days that sit past
  // the right edge: the wheel scrolls the panel behind the strip instead.
  // Attached by hand rather than through `onWheel` because React registers
  // wheel listeners as passive, which can't call `preventDefault`.
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Pinch-zoom and a trackpad swipe that already means sideways are the
      // browser's to handle.
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      // Firefox reports lines and pages; turn both into pixels.
      const unit = e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? el.clientWidth : 1;
      const delta = e.deltaY * unit;
      // At either end the strip has nothing left to give, so let the event
      // through and the itinerary keeps scrolling as it did.
      if (delta < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= max - EDGE_SLACK) return;
      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + delta));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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
      // webkit pseudo-element); the strip still scrolls.
      className="no-scrollbar"
      style={{
        position: "sticky",
        top: 0,
        zIndex: 2,
        display: "flex",
        gap: 6,
        overflowX: "auto",
        // Bleeds over the panel's 16px padding so chips scrolling out of the
        // strip aren't visible beside it, and sits on the panel's own white so
        // the day cards pass behind it rather than through it.
        margin: "0 -16px 10px",
        padding: "6px 16px 8px",
        background: theme.color.surface0,
        borderBottom: `1px solid ${theme.color.borderSubtle}`,
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-current={activeKey == null ? "true" : undefined}
        style={{
          ...chipBase,
          color: activeKey == null ? theme.color.deepIndigoText : theme.color.textSecondary,
          background: activeKey == null ? theme.color.tintBg : theme.color.surface0,
          border: `1px solid ${activeKey == null ? theme.color.tintBorder : theme.color.borderStd}`,
        }}
      >
        Overview
      </button>
      {groups.map((group, gi) => {
        const active = group.dayKey === activeKey;
        const isPast = isDayPassed(group.dayKey, today);
        const name = dayAnchorName(nodes, group);
        return (
          <button
            key={group.dayKey}
            ref={(el) => { chipRefs.current[group.dayKey] = el; }}
            type="button"
            onClick={() => onSelect(group.dayKey)}
            aria-current={active ? "true" : undefined}
            data-testid="day-tab"
            style={{
              ...chipBase,
              color: isPast ? theme.color.textPlaceholder : active ? theme.color.deepIndigoText : theme.color.textBody,
              background: active ? theme.color.tintBg : theme.color.surface0,
              border: `1px solid ${active ? theme.color.tintBorder : theme.color.borderStd}`,
            }}
          >
            <span
              aria-hidden
              data-testid="day-tab-dot"
              style={{ width: 8, height: 8, borderRadius: "50%", background: isPast ? ROUTE_PASSED_COLOR : routeDayColor(gi), flex: "none" }}
            />
            Day {gi + 1}
            {name && <span style={{ fontWeight: 600, color: isPast ? theme.color.textPlaceholder : theme.color.textSecondary }}>{truncate(name)}</span>}
          </button>
        );
      })}
    </div>
  );
}
