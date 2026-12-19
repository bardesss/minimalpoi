import type { Category, Poi, VisitedFilter } from "../../types/api";
import type { MapViewMode } from "../../lib/mapViewPref";
import type { SortMode } from "../../lib/sortPref";
import type { ListDensity } from "../../lib/listDensityPref";
import { activeFilterNames } from "../../lib/activeFilters";
import CategoryChips from "./CategoryChips";
import FilterPopover from "./FilterPopover";
import FilterStatus from "./FilterStatus";
import ListToolbar from "./ListToolbar";
import PoiList from "./PoiList";
import SearchBox from "./SearchBox";

export interface SidebarContentProps {
  search: string;
  onSearch: (v: string) => void;
  categories: Category[];
  activeCategoryIds: number[];
  onToggleCategory: (id: number) => void;
  onClearCategories: () => void;
  /** Whether any place has no category (drives the "Uncategorized" chip). */
  hasUncategorized: boolean;
  visited: VisitedFilter;
  onVisitedChange: (v: VisitedFilter) => void;
  /** The places that are left after the filters, in order. */
  pois: Poi[];
  /** How many places there are without any filter. */
  total: number;
  onClearFilters: () => void;
  onAddPlace: () => void;
  categoriesById: Record<number, Category>;
  myVisitedPoiIds: Set<number>;
  selectedId: number | null;
  onSelect: (id: number) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  viewMode: MapViewMode;
  onViewModeChange: (mode: MapViewMode) => void;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  density: ListDensity;
  onDensityChange: (d: ListDensity) => void;
  /** Mobile: chips scroll horizontally and the filters tuck beside the search box. */
  mobile?: boolean;
  onHover?: (id: number | null) => void;
}

/** Search + filters + results list — shared by the desktop aside and the mobile sheet. */
export default function SidebarContent(props: SidebarContentProps) {
  const filterProps = {
    visited: props.visited,
    onVisitedChange: props.onVisitedChange,
    sortMode: props.sortMode,
    onSortChange: props.onSortChange,
    viewMode: props.viewMode,
    onViewModeChange: props.onViewModeChange,
    density: props.density,
    onDensityChange: props.onDensityChange,
  };
  // Nothing to filter yet (or no answer yet) means no filter to blame.
  const filterNames = props.total === 0 ? [] : activeFilterNames(
    { search: props.search, categoryIds: props.activeCategoryIds, visited: props.visited },
    props.categories,
  );
  return (
    <>
      <SearchBox
        value={props.search}
        onChange={props.onSearch}
        compact={props.mobile}
        // Mobile tucks the filters trigger beside search so it doesn't cost a row;
        // desktop shows the filters inline in their own bar below the chips.
        trailing={props.mobile ? <FilterPopover {...filterProps} mobile /> : undefined}
      />
      <CategoryChips
        categories={props.categories}
        activeIds={props.activeCategoryIds}
        onToggle={props.onToggleCategory}
        onClear={props.onClearCategories}
        scroll={props.mobile}
        showUncategorized={props.hasUncategorized}
      />
      {!props.mobile && <ListToolbar {...filterProps} count={filterNames.length > 0 || props.isLoading || props.isError ? undefined : props.pois.length} />}
      <FilterStatus shown={props.pois.length} total={props.total} names={filterNames} onClear={props.onClearFilters} mobile={props.mobile} />
      <PoiList
        key={props.density}
        pois={props.pois}
        categoriesById={props.categoriesById}
        myVisitedPoiIds={props.myVisitedPoiIds}
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        isLoading={props.isLoading}
        isError={props.isError}
        onRetry={props.onRetry}
        onHover={props.onHover}
        density={props.density}
        total={props.total}
        filterNames={filterNames}
        onClearFilters={props.onClearFilters}
        onAddPlace={props.onAddPlace}
      />
    </>
  );
}
