import { theme } from "../../theme";
import { plural } from "../../lib/plural";
import type { MapViewMode } from "../../lib/mapViewPref";
import type { SortMode } from "../../lib/sortPref";
import type { ListDensity } from "../../lib/listDensityPref";
import type { VisitedFilter } from "../../types/api";
import FilterControls from "./FilterControls";

/**
 * Desktop control bar under the category chips: the filters shown inline (there's
 * room) with the place-count right-aligned. The mobile sheet doesn't render this —
 * it tucks the filters beside the search box and keeps the count in the sheet handle.
 */
export default function ListToolbar({
  visited,
  onVisitedChange,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
  density,
  onDensityChange,
  count,
}: {
  visited: VisitedFilter;
  onVisitedChange: (v: VisitedFilter) => void;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  viewMode: MapViewMode;
  onViewModeChange: (mode: MapViewMode) => void;
  density: ListDensity;
  onDensityChange: (d: ListDensity) => void;
  count?: number;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: theme.space.md, flexWrap: "wrap", padding: "8px 20px", borderBottom: `1px solid ${theme.color.line}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: theme.space.md, flexWrap: "wrap", minWidth: 0 }}>
        <FilterControls
          visited={visited}
          onVisitedChange={onVisitedChange}
          sortMode={sortMode}
          onSortChange={onSortChange}
          viewMode={viewMode}
          onViewModeChange={onViewModeChange}
          density={density}
          onDensityChange={onDensityChange}
        />
      </div>
      {count != null && (
        <span style={{ fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink, whiteSpace: "nowrap" }}>
          {plural(count, "place")}
        </span>
      )}
    </div>
  );
}
