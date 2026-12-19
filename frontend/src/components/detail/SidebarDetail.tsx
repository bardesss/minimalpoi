import { useRef } from "react";
import type { Category, Poi } from "../../types/api";
import { theme } from "../../theme";
import { useDialog } from "../../lib/useDialog";
import { DetailBody, DetailHero, DetailSummary } from "./DetailParts";
import DetailControls from "./DetailControls";
import { useDetailPosition } from "./useDetailPosition";
import Button from "../ui/Button";

/**
 * Narrow-desktop place detail (769–1279px): shown inside the sidebar in place
 * of the list, so the map keeps its full width. "Back to list" returns to the
 * list, which stayed mounted (scroll position intact).
 */
export default function SidebarDetail({ poi, category, onClose, onEdit, onDelete, canModify = true }: { poi: Poi; category: Category | undefined; onClose: () => void; onEdit: () => void; onDelete: () => void; canModify?: boolean }) {
  const { dialogRef } = useDialog<HTMLDivElement>(onClose, { closeOnBackdrop: false, trapFocus: false });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useDetailPosition(dialogRef, scrollRef, poi.id);
  return (
    <div ref={dialogRef} role="region" aria-label={poi.name} style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", background: theme.color.surface0 }}>
      <div style={{ padding: `${theme.space.lg}px ${theme.space.xl}px`, borderBottom: `1px solid ${theme.color.line}`, flex: "none" }}>
        <Button data-focus-id="list" onClick={onClose} size="sm">← Back to list</Button>
      </div>
      <div ref={scrollRef} className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <DetailHero poi={poi} category={category} />
        <DetailSummary poi={poi} />
        <DetailBody poi={poi} />
      </div>
      {canModify && <div style={{ display: "flex", padding: "14px 18px", borderTop: `1px solid ${theme.color.line}`, flex: "none" }}>
        <DetailControls key={poi.id} poi={poi} layout="footer" onEdit={onEdit} onDelete={onDelete} />
      </div>}
    </div>
  );
}
