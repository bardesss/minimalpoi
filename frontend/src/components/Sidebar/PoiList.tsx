import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Category, Poi } from "../../types/api";
import type { ListDensity } from "../../lib/listDensityPref";
import { theme } from "../../theme";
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
  filtersActive = false,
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
  /** Whether a search term or filter is narrowing `pois`. The list is handed
   * places that are already filtered, so without this it cannot tell "you have
   * no places" from "your filters hid them all" and ends up asserting the
   * first when the second is true. */
  filtersActive?: boolean;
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
        className="poi-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: density === "list" ? "8px 12px 12px" : 12, display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: density === "list" ? 4 : 10, gridAutoRows: "min-content", alignContent: "start" }}
      >
        {Array.from({ length: cols * 3 }).map((_, i) => (
          <div key={i} style={{ height: placeholderHeight, borderRadius: theme.radius.card, background: theme.color.surface1 }} />
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <div style={{ flex: 1, padding: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
        <p style={{ color: theme.color.textSecondary, margin: 0 }}>Couldn't load places.</p>
        <button type="button" onClick={onRetry} style={{ ...ghostRetry }}>Retry</button>
      </div>
    );
  }
  if (pois.length === 0) {
    return (
      <div style={{ flex: 1, padding: 24, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, textAlign: "center" }}>
        <p style={{ fontWeight: 700, color: theme.color.textPrimary, margin: 0 }}>
          {filtersActive ? "Nothing matches these filters" : "No places yet"}
        </p>
        <p style={{ color: theme.color.textPlaceholder, margin: 0, fontSize: theme.text.body }}>
          {filtersActive
            ? "Your places are still there. Change the filters or clear the search to see them."
            : 'Add your first place with the "+ Add place" button on the map.'}
        </p>
      </div>
    );
  }
  return (
    <div ref={parentRef} className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: density === "list" ? "8px 12px 12px" : 12 }}>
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
                gridTemplateColumns: `repeat(${cols}, 1fr)`,
                gap: density === "list" ? 4 : 10,
                paddingBottom: density === "list" ? 4 : 10,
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

const ghostRetry = {
  background: theme.color.surface0,
  color: theme.color.textBody,
  border: `1px solid ${theme.color.borderStd}`,
  borderRadius: theme.radius.input,
  padding: "8px 16px",
  fontFamily: theme.font.ui,
  fontWeight: 700,
  cursor: "pointer",
} as const;
