import { Fragment } from "react";
import { Navigation } from "lucide-react";
import { figureStyle, theme } from "../../theme";
import { formatTravel } from "../../lib/formatTravel";
import { formatTemps, weatherLook } from "../../lib/weatherCode";
import type { DayForecast } from "../../types/api";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { TOUCH } from "../ui/styles";

// A day's header, on white: the place the day is about, with the date, "Day N",
// the stop count and the day's driving under it. The whole left side is the fold
// toggle, for a big hit area. Right: the day's forecast, then a Navigate button.
// Past days are muted.
export default function DayHeader({ label, place, dayNumber, distance_m, duration_s, collapsed, muted, stopCount, onToggle, onNavigate, color, forecast }: {
  /** The date, e.g. "THU 16 JUL". The title of a day without a place. */
  label: string;
  /** The place the day is about. */
  place?: string | null;
  dayNumber: number;
  distance_m: number;
  duration_s: number;
  collapsed: boolean;
  muted: boolean;
  stopCount: number;
  onToggle: () => void;
  /** Omitted on a day without a drive, which then has no Navigate button. */
  onNavigate?: () => void;
  color?: string;
  /** This day's forecast, when weather is enabled and the day has one. Absent
   * renders nothing at all, which is what keeps the public share view and the
   * toggle-off state exactly as they were. */
  forecast?: DayForecast;
}) {
  const touch = useNeedsTouchTargets();
  const look = forecast ? weatherLook(forecast.code) : null;
  const temps = forecast ? formatTemps(forecast.temp_max_c, forecast.temp_min_c) : "";
  const WeatherIcon = look?.icon;
  const facts = [
    ...(place ? [label] : []),
    `Day ${dayNumber}`,
    `${stopCount} ${stopCount === 1 ? "stop" : "stops"}`,
    ...(distance_m > 0 ? [formatTravel(distance_m, duration_s)] : []),
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: theme.space.md, padding: `${theme.space.md}px 0`, marginBottom: theme.space.sm, background: theme.color.surface0, borderBottom: theme.rule.edge }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        style={{ display: "flex", alignItems: "baseline", gap: theme.space.md, flex: 1, minWidth: 0, minHeight: touch ? TOUCH : undefined, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
      >
        <span aria-hidden style={{ flex: "none", fontSize: theme.text.micro, color: theme.color.inkMuted }}>{collapsed ? "▸" : "▾"}</span>
        {color && (
          <span
            data-testid="day-color"
            aria-hidden
            style={{ width: 10, height: 10, background: color, flex: "none" }}
          />
        )}
        <span style={{ minWidth: 0 }}>
          <span data-testid="day-title" style={{ display: "block", fontFamily: theme.font.cond, fontSize: theme.text.title, fontWeight: 700, lineHeight: 1.25, overflowWrap: "anywhere", color: muted ? theme.color.inkMuted : theme.color.ink }}>{place ?? label}</span>{" "}
          {/* Each figure stays whole; the line breaks between them. */}
          <span style={{ ...figureStyle, display: "block", fontSize: theme.text.small, color: theme.color.inkMuted }}>
            {facts.map((fact, i) => (
              <Fragment key={fact}>{i > 0 && " · "}<span style={{ whiteSpace: "nowrap" }}>{fact}</span></Fragment>
            ))}
          </span>
        </span>
      </button>
      <div style={{ display: "flex", alignItems: "center", gap: theme.space.lg, flex: "none" }}>
        {look && WeatherIcon && (
          <span
            data-testid="day-weather"
            title={look.label}
            aria-label={temps ? `${look.label}, ${temps}` : look.label}
            style={{ display: "flex", alignItems: "center", gap: theme.space.xs, color: theme.color.inkMuted }}
          >
            <WeatherIcon size={14} aria-hidden />
            {temps && (
              <span style={{ ...figureStyle, fontSize: theme.text.small }}>{temps}</span>
            )}
          </span>
        )}
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label={`Navigate ${label}`}
            title="Navigate"
            style={{ color: theme.color.ink, background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", minWidth: touch ? TOUCH : undefined, minHeight: touch ? TOUCH : undefined }}
          >
            <Navigation size={16} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
