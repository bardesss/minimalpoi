import type { Category } from "../../types/api";
import { theme } from "../../theme";
import { UNCATEGORIZED_ID } from "../../lib/filterPois";
import { useHorizontalWheel } from "../../lib/useHorizontalWheel";
import { FilterChip } from "../ui/Chip";

export default function CategoryChips({
  categories,
  activeIds,
  onToggle,
  onClear,
  scroll = false,
  showUncategorized = false,
}: {
  categories: Category[];
  activeIds: number[];
  onToggle: (id: number) => void;
  onClear: () => void;
  /** Mobile: lay chips out in a single horizontally scrollable row. */
  scroll?: boolean;
  /** Show an "Uncategorized" chip for places with no category. */
  showUncategorized?: boolean;
}) {
  // Only the scrolling layout can overflow; on the wrapping one the hook sees
  // nothing to scroll and leaves the wheel alone.
  const rowRef = useHorizontalWheel<HTMLDivElement>();
  const layout = scroll
    ? ({ flexWrap: "nowrap", overflowX: "auto", WebkitOverflowScrolling: "touch" } as const)
    : ({ flexWrap: "wrap" } as const);
  return (
    <div ref={rowRef} className={scroll ? "no-scrollbar" : undefined} style={{ display: "flex", gap: 7, padding: scroll ? "6px 20px" : "12px 20px", ...layout }}>
      <FilterChip selected={activeIds.length === 0} onClick={onClear} roomy={scroll}>All</FilterChip>
      {categories.map((c) => (
        <FilterChip key={c.id} selected={activeIds.includes(c.id)} color={c.color} onClick={() => onToggle(c.id)} roomy={scroll}>{c.name}</FilterChip>
      ))}
      {showUncategorized && (
        <FilterChip selected={activeIds.includes(UNCATEGORIZED_ID)} color={theme.color.inkMuted} onClick={() => onToggle(UNCATEGORIZED_ID)} roomy={scroll}>Uncategorized</FilterChip>
      )}
    </div>
  );
}
