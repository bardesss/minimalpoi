import { theme } from "../../theme";
import type { Category, Poi } from "../../types/api";
import { useDialog } from "../../lib/useDialog";
import BottomSheet from "../BottomSheet";
import type { Snap } from "../useSheetDrag";
import { CategoryPill, DetailCloseButton, DetailBody, DetailHero, DetailSummary } from "./DetailParts";
import DetailControls from "./DetailControls";
import { useDetailState } from "./detailState";
import { useDetailPosition } from "./useDetailPosition";

/**
 * Mobile place detail: a draggable sheet over the map (peek / half / full)
 * that replaces the list sheet while a place is selected. Peek shows the name
 * and the action row; the map stays interactive above it.
 */
export default function DetailSheet({ poi, category, onClose, onEdit, onDelete, canModify = true, hidden }: { poi: Poi; category: Category | undefined; onClose: () => void; onEdit: () => void; onDelete: () => void; canModify?: boolean; /** Makes room for the map, and comes back as it was. */ hidden?: boolean }) {
  const { dialogRef } = useDialog<HTMLDivElement>(onClose, { closeOnBackdrop: false, trapFocus: false });
  // The dialog element is also the sheet's scroller.
  useDetailPosition(dialogRef, dialogRef, poi.id);
  const snap = useDetailState<Snap>(poi.id, "sheet", "peek");
  return (
    <BottomSheet label={poi.name} heldSnap={snap} insetKey="detail-sheet" hidden={hidden} handleLabel="Drag to resize details">
      <div ref={dialogRef} className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: theme.space.md, padding: `0 ${theme.space.xl}px` }}>
          <CategoryPill category={category} />
          <span style={{ flex: 1 }} />
          <DetailControls key={poi.id} poi={poi} layout="header" onEdit={onEdit} onDelete={onDelete} canModify={canModify} trailing={<span data-focus-id="list" style={{ display: "contents" }}><DetailCloseButton onClick={onClose} style={{ border: "none", background: theme.color.rail }} /></span>} />
        </div>
        <DetailSummary poi={poi} compact />
        <DetailHero poi={poi} category={category} compact />
        <div style={{ height: 16 }} />
        <DetailBody poi={poi} />
      </div>
    </BottomSheet>
  );
}
