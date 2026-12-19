import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Category, Poi } from "../../types/api";
import type { ListDensity } from "../../lib/listDensityPref";
import { theme } from "../../theme";
import { moveFocusFromRetry } from "../../lib/moveFocus";
import Button from "../ui/Button";
import VisuallyHidden from "../ui/VisuallyHidden";
import { useMediaQuery } from "../../lib/useMediaQuery";
import PoiCard from "./PoiCard";
import PoiRow from "./PoiRow";

/** Estimated row height (card + gap) used to seed the virtualizer before rows
 * are actually measured. Cards have a slightly variable height (rating badge,
 * visited badge, city/flag line), so the real size is measured per-row via
 * `measureElement` once rendered. */
const ESTIMATED_ROW_HEIGHT = 150;

export default function PoiList({
  pois,
  categoriesById,
  selectedId,
  onSelect,
  isLoading,
  isError,
  onRetry,
  myVisitedPoiIds,
  onHover,
  density = "cards",
  total = pois.length,
  filterNames = [],
  onClearFilters,
  onAddPlace,
}: {
  pois: Poi[];
  categoriesById: Record<number, Category>;
  selectedId: number | null;
  onSelect: (id: number) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  myVisitedPoiIds: Set<number>;
  onHover?: (id: number | null) => void;
  density?: ListDensity;
  /** All places and the filters that narrow them to `pois`. An empty list is
   * either "you have none" or "your filters hide them", and `pois` alone
   * cannot tell which. */
  total?: number;
  filterNames?: string[];
  onClearFilters?: () => void;
  onAddPlace?: () => void;
}) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  // 3 columns only on very wide screens; 2 otherwise. The "List" density is
  // always a single column of compact rows.
  const wide = useMediaQuery("(min-width: 1600px)");
  const cols = density === "list" ? 1 : wide ? 3 : 2;
  const rowCount = Math.ceil(pois.length / cols);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (density === "list" ? 52 : ESTIMATED_ROW_HEIGHT),
    overscan: 6,
  });

  // Reveal the selected card's row, but only when the selection actually
  // changes — not on every re-sort/filter that gives `pois` a new identity
  // (e.g. distance-sort re-sorting on every map pan), which would otherwise
  // snap the selected card back into view.
  const prevSelectedRef = useRef<number | null>(null);
  useEffect(() => {
    if (selectedId != null && selectedId !== prevSelectedRef.current) {
      const idx = pois.findIndex((p) => p.id === selectedId);
      if (idx >= 0) rowVirtualizer.scrollToIndex(Math.floor(idx / cols), { align: "auto" });
    }
    prevSelectedRef.current = selectedId;
  }, [selectedId, cols, pois, rowVirtualizer]);

  if (isLoading) {
    // The skeleton stands in for the real grid, so it uses the real grid's
    // column count and row height. A fixed 2-column skeleton reflows the moment
    // the data lands at list density (1 column) or above 1600px (3).
    // Heights without the gap: the grid below adds it.
    const placeholderHeight = density === "list" ? 48 : 119;
    return (
      <div
        data-testid="poi-skeleton"
        role="status"
        className="poi-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: density === "list" ? `${theme.space.md}px ${theme.space.lg}px ${theme.space.lg}px` : theme.space.lg, display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: density === "list" ? theme.space.xs : 10, gridAutoRows: "min-content", alignContent: "start" }}
      >
        {Array.from({ length: cols * 3 }).map((_, i) => (
          <div key={i} aria-hidden className="skeleton" style={{ height: placeholderHeight, borderRadius: theme.radius.card, background: theme.color.rail }} />
        ))}
        <VisuallyHidden>Loading your places</VisuallyHidden>
      </div>
    );
  }
  if (isError) {
    return (
      <div style={{ flex: 1, padding: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: theme.space.lg }}>
        <p style={{ color: theme.color.inkSoft, margin: 0 }}>Couldn't load places.</p>
        <Button onClick={(e) => { onRetry(); moveFocusFromRetry(e.currentTarget); }} style={{ padding: `${theme.space.md}px ${theme.space.xl}px` }}>Retry</Button>
      </div>
    );
  }
  if (pois.length === 0) {
    const hidden = total > 0;
    return (
      <div style={{ flex: 1, padding: theme.space.xxl, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: theme.space.md, textAlign: "center" }}>
        <p style={{ fontWeight: 700, color: theme.color.ink, margin: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
          {hidden ? `No places match ${filterNames.join(", ")}` : "No places yet"}
        </p>
        <p style={{ color: theme.color.inkMuted, margin: 0, fontSize: theme.text.body }}>
          {hidden
            ? total === 1 ? "Your place is still there." : `Your ${total} places are still there.`
            : "Save a place and it shows up here and on the map."}
        </p>
        {hidden
          ? <Button onClick={onClearFilters} style={{ marginTop: theme.space.sm }}>Clear filters</Button>
          : <Button variant="primary" onClick={onAddPlace} style={{ marginTop: theme.space.sm }}>Add place</Button>}
      </div>
    );
  }
  return (
    <div ref={parentRef} data-focus-id="list" tabIndex={-1} role="group" aria-label="Places" className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: density === "list" ? `${theme.space.md}px ${theme.space.lg}px ${theme.space.lg}px` : theme.space.lg }}>
      <div style={{ height: rowVirtualizer.getTotalSize(), position: "relative" }}>
        {rowVirtualizer.getVirtualItems().map((vr) => {
          const start = vr.index * cols;
          const rowPois = pois.slice(start, start + cols);
          return (
            <div
              key={vr.key}
              data-index={vr.index}
              ref={rowVirtualizer.measureElement}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${vr.start}px)`,
                display: "grid",
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gap: density === "list" ? theme.space.xs : 10,
                paddingBottom: density === "list" ? theme.space.xs : 10,
              }}
            >
              {rowPois.map((p) =>
                density === "list" ? (
                  <PoiRow key={p.id} poi={p} category={p.category_id != null ? categoriesById[p.category_id] : undefined} selected={p.id === selectedId} onSelect={onSelect} visited={myVisitedPoiIds.has(p.id)} onHover={onHover} />
                ) : (
                  <PoiCard key={p.id} poi={p} category={p.category_id != null ? categoriesById[p.category_id] : undefined} selected={p.id === selectedId} onSelect={onSelect} visited={myVisitedPoiIds.has(p.id)} onHover={onHover} />
                ),
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
