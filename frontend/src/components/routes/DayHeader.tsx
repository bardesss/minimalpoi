import { Navigation } from "lucide-react";
import { figureStyle, theme } from "../../theme";
import { formatTravel } from "../../lib/formatTravel";
import { formatTemps, weatherLook } from "../../lib/weatherCode";
import type { DayForecast } from "../../types/api";
import { useIsMobile } from "../../lib/useMediaQuery";

// Day-card header: a click-to-fold bar (the whole bar is the toggle, for a big
// hit area). Left: chevron + a prominent day label with a quiet "Day N" marker;
// the stop count shows only when collapsed. Right: the day's forecast, the
// day's driving total, then a Navigate button. The label and the forecast both
// mute for past days.
export default function DayHeader({ label, dayNumber, distance_m, duration_s, collapsed, muted, stopCount, onToggle, onNavigate, color, forecast }: {
  label: string;
  dayNumber: number;
  distance_m: number;
  duration_s: number;
  collapsed: boolean;
  muted: boolean;
  stopCount: number;
  onToggle: () => void;
  onNavigate: () => void;
  color?: string;
  /** This day's forecast, when weather is enabled and the day has one. Absent
   * renders nothing at all, which is what keeps the public share view and the
   * toggle-off state exactly as they were. */
  forecast?: DayForecast;
}) {
  const isMobile = useIsMobile();
  const look = forecast ? weatherLook(forecast.code) : null;
  const temps = forecast ? formatTemps(forecast.temp_max_c, forecast.temp_min_c) : "";
  const WeatherIcon = look?.icon;
  return (
    // The row wraps rather than squeezes. The date, the driving total and the
    // forecast each arrived separately and together they outgrow a phone-width
    // sheet; with a non-shrinking right cluster all of that pressure used to
    // land on the date, which broke at its spaces into "MA / 7 / DEC". The
    // button now keeps its content width (no `minWidth: 0`) and the label never
    // breaks, so when there is no room the cluster drops to a second line
    // instead and the date stays whole.
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: theme.space.md, flexWrap: "wrap" }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        style={{ display: "flex", alignItems: "baseline", gap: theme.space.md, flex: 1, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
      >
        <span aria-hidden style={{ fontSize: theme.text.micro, color: theme.color.textPlaceholder }}>{collapsed ? "▸" : "▾"}</span>
        {color && (
          <span
            data-testid="day-color"
            aria-hidden
            style={{ width: 10, height: 10, background: color, flex: "none", alignSelf: "center" }}
          />
        )}
        <span style={{ fontFamily: theme.font.ui, fontSize: theme.text.body, fontWeight: 700, letterSpacing: ".02em", whiteSpace: "nowrap", color: muted ? theme.color.textPlaceholder : theme.color.textPrimary }}>{label}</span>
        <span style={{ fontSize: theme.text.small, fontWeight: 700, whiteSpace: "nowrap", color: theme.color.textPlaceholder }}>Day {dayNumber}</span>
        {collapsed && <span style={{ fontSize: theme.text.small, fontWeight: 700, whiteSpace: "nowrap", color: theme.color.textCoord }}>· {stopCount} stops</span>}
      </button>
      <div style={{ display: "flex", alignItems: "center", gap: theme.space.lg, flex: "none", marginLeft: "auto" }}>
        {look && WeatherIcon && (
          <span
            data-testid="day-weather"
            title={look.label}
            aria-label={temps ? `${look.label}, ${temps}` : look.label}
            style={{ display: "flex", alignItems: "center", gap: theme.space.xs, color: muted ? theme.color.textPlaceholder : theme.color.textCoord }}
          >
            <WeatherIcon size={14} aria-hidden />
            {temps && (
              <span style={{ ...figureStyle, fontSize: theme.text.small }}>{temps}</span>
            )}
          </span>
        )}
        {distance_m > 0 && (
          <span style={{ ...figureStyle, fontSize: theme.text.small, color: theme.color.textCoord }}>
            {formatTravel(distance_m, duration_s)}
          </span>
        )}
        <button
          type="button"
          onClick={onNavigate}
          aria-label={`Navigate ${label}`}
          title="Navigate"
          style={{ color: theme.color.link, background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", minWidth: isMobile ? 44 : undefined, minHeight: isMobile ? 44 : undefined }}
        >
          <Navigation size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
