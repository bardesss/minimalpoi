import { Eye, ArrowUpDown } from "lucide-react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { TOUCH } from "../ui/styles";
import type { MapViewMode } from "../../lib/mapViewPref";
import type { SortMode } from "../../lib/sortPref";
import type { ListDensity } from "../../lib/listDensityPref";
import type { VisitedFilter } from "../../types/api";

const VIEW_MODES: { mode: MapViewMode; label: string; title: string }[] = [
  { mode: "fit", label: "Fit results", title: "Frame the map on the current results" },
  { mode: "center", label: "Default view", title: "Go to the default map position and stay there" },
];

const DENSITIES: { value: ListDensity; label: string }[] = [
  { value: "cards", label: "Cards" },
  { value: "list", label: "List" },
];

const SORTS: { mode: SortMode; label: string }[] = [
  { mode: "recent", label: "Recently added" },
  { mode: "name", label: "Name (A–Z)" },
  { mode: "rating", label: "Top rated" },
  { mode: "distance", label: "Nearest to map center" },
];

const VISITED: { value: VisitedFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "visited", label: "Visited" },
  { value: "not", label: "Not visited" },
];

const selectStyle = {
  border: "none",
  background: "transparent",
  color: theme.color.inkMuted,
  fontFamily: theme.font.ui,
  fontSize: theme.text.small,
  fontWeight: 700,
  cursor: "pointer",
} as const;

const wrapStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: theme.space.xs,
  border: `1px solid ${theme.color.edge}`,
  borderRadius: theme.radius.pill,
  background: theme.color.surface0,
  padding: "3px 8px",
} as const;

interface FilterControlsProps {
  visited: VisitedFilter;
  onVisitedChange: (v: VisitedFilter) => void;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  viewMode: MapViewMode;
  onViewModeChange: (mode: MapViewMode) => void;
  density: ListDensity;
  onDensityChange: (d: ListDensity) => void;
  /** The phone layout, which stacks these in a panel. */
  mobile?: boolean;
}

/**
 * The visited / sort / map-view controls, rendered as a fragment so the parent
 * decides flow: a horizontal row inline on the desktop toolbar, or a vertical
 * stack inside the mobile FilterPopover panel.
 */
export default function FilterControls({
  visited,
  onVisitedChange,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
  density,
  onDensityChange,
  mobile = false,
}: FilterControlsProps) {
  const touch = useNeedsTouchTargets();
  const roomy = mobile || touch;
  const minHeight = roomy ? TOUCH : undefined;
  // The select fills the pill, so all of it can be pressed.
  const wrap = roomy ? { ...wrapStyle, padding: "0 7px" } : wrapStyle;
  const select = { ...selectStyle, minHeight, ...(roomy && { flex: 1 }) };
  return (
    <>
      <span style={wrap}>
        <Eye size={13} color={theme.color.inkMuted} aria-hidden />
        <select
          aria-label="Filter by visited"
          value={visited}
          onChange={(e) => onVisitedChange(e.target.value as VisitedFilter)}
          style={select}
        >
          {VISITED.map(({ value, label }) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </span>
      <span style={wrap}>
        <ArrowUpDown size={13} color={theme.color.inkMuted} aria-hidden />
        <select
          aria-label="Sort places"
          value={sortMode}
          onChange={(e) => onSortChange(e.target.value as SortMode)}
          style={select}
        >
          {SORTS.map(({ mode, label }) => (
            <option key={mode} value={mode}>{label}</option>
          ))}
        </select>
      </span>
      <span role="group" aria-label="Map view" className="ring-inside" style={{ display: "inline-flex", borderRadius: theme.radius.pill, border: `1px solid ${theme.color.edge}`, overflow: "hidden" }}>
        {VIEW_MODES.map(({ mode, label, title }) => {
          const viewActive = viewMode === mode;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={viewActive}
              onClick={() => onViewModeChange(mode)}
              title={title}
              style={{ border: "none", cursor: "pointer", fontFamily: theme.font.ui, fontSize: theme.text.small, fontWeight: 700, minHeight, padding: roomy ? "9px 14px" : "4px 11px", background: viewActive ? theme.color.ink : "transparent", color: viewActive ? theme.color.surface0 : theme.color.inkMuted }}
            >
              {label}
            </button>
          );
        })}
      </span>
      <span role="group" aria-label="List layout" className="ring-inside" style={{ display: "inline-flex", borderRadius: theme.radius.pill, border: `1px solid ${theme.color.edge}`, overflow: "hidden" }}>
        {DENSITIES.map(({ value, label }) => {
          const active = density === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => onDensityChange(value)}
              style={{ border: "none", cursor: "pointer", fontFamily: theme.font.ui, fontSize: theme.text.small, fontWeight: 700, minHeight, padding: roomy ? "9px 14px" : "4px 11px", background: active ? theme.color.ink : "transparent", color: active ? theme.color.surface0 : theme.color.inkMuted }}
            >
              {label}
            </button>
          );
        })}
      </span>
    </>
  );
}
