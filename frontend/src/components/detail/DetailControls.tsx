import { useEffect, useRef, type ReactNode } from "react";
import { theme } from "../../theme";
import MenuButton from "../MenuButton";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { useComments } from "../../queries/hooks";
import { listOf, plural } from "../../lib/plural";
import type { Poi } from "../../types/api";
import { useDetailState } from "./detailState";

/** Other people's reviews go with a place, so the question counts them. */
function ConfirmPlace({ poi, onConfirm, onCancel }: { poi: Poi; onConfirm: () => void; onCancel: () => void }) {
  const comments = useComments(poi.id).data?.length ?? 0;
  const lost = [
    ...(poi.rating_count > 0 ? [plural(poi.rating_count, "rating")] : []),
    ...(comments > 0 ? [plural(comments, "comment")] : []),
  ];
  return (
    <ConfirmBar
      question={`Delete ${poi.name}?`}
      detail={`${lost.length > 0 ? `Also deletes ${listOf(lost)}. ` : ""}Routes keep the stop, without the link.`}
      confirmLabel="Delete place"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/**
 * Edit + a "⋯" menu holding Delete, with an inline confirmation. `footer` is
 * the sticky bar of the desktop panel/sidebar; `header` is the compact row at
 * the top of the mobile sheet (with the close button passed as `trailing`).
 * Containers key this by place id so an armed confirmation never carries over
 * to another place.
 */
export default function DetailControls({ poi, onEdit, onDelete, layout, trailing, canModify = true }: { poi: Poi; onEdit: () => void; onDelete: () => void; layout: "footer" | "header"; trailing?: ReactNode; canModify?: boolean }) {
  const [confirming, setConfirming] = useDetailState(poi.id, "confirming", false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Set when the confirmation is dismissed, so focus goes back to the ⋯ trigger
  // (which re-mounts) instead of falling to <body>.
  const returnFocusRef = useRef(false);
  const compact = layout === "header";
  // 44px minimum in both layouts: coarse-pointer tablets use the footer layout.
  const small = { ...(compact ? { padding: `${theme.space.md}px ${theme.space.lg}px` } : {}), minHeight: 44 };

  useEffect(() => {
    if (!confirming && returnFocusRef.current) {
      returnFocusRef.current = false;
      rootRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
    }
  }, [confirming]);

  function cancel() {
    returnFocusRef.current = true;
    setConfirming(false);
  }

  if (!canModify) return <>{trailing}</>;

  if (confirming) return <ConfirmPlace poi={poi} onConfirm={onDelete} onCancel={cancel} />;

  return (
    <div ref={rootRef} style={{ display: "flex", alignItems: "center", gap: compact ? theme.space.sm : 9, flex: compact ? undefined : 1 }}>
      <Button aria-label="Edit place" onClick={onEdit} variant={compact ? "ghost" : "primary"} style={compact ? small : { flex: 1, minHeight: 44 }}>
        {compact ? "Edit" : "Edit place"}
      </Button>
      <MenuButton
        label="⋯"
        ariaLabel="More actions"
        menuLabel="Place actions"
        placement={compact ? "below" : "above"}
        triggerStyle={{ padding: "0 14px", minHeight: 44, fontSize: theme.text.title, lineHeight: 1 }}
        items={[{ key: "delete", label: "Delete place", danger: true, onSelect: () => setConfirming(true) }]}
      />
      {trailing}
    </div>
  );
}
