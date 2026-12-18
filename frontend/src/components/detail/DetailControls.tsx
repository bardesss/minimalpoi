import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { theme } from "../../theme";
import MenuButton from "../MenuButton";
import Button from "../ui/Button";

/**
 * Edit + a "⋯" menu holding Delete, with an inline confirmation. `footer` is
 * the sticky bar of the desktop panel/sidebar; `header` is the compact row at
 * the top of the mobile sheet (with the close button passed as `trailing`).
 * Containers key this by place id so an armed confirmation never carries over
 * to another place.
 */
export default function DetailControls({ onEdit, onDelete, layout, trailing, canModify = true }: { onEdit: () => void; onDelete: () => void | Promise<void>; layout: "footer" | "header"; trailing?: ReactNode; canModify?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  // Set when the confirmation is dismissed, so focus goes back to the ⋯ trigger
  // (which re-mounts) instead of falling to <body>.
  const returnFocusRef = useRef(false);
  const compact = layout === "header";
  // 44px minimum in both layouts: coarse-pointer tablets use the footer layout.
  const small = { ...(compact ? { padding: `${theme.space.md}px ${theme.space.lg}px` } : {}), minHeight: 44 };

  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false;
      rootRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
    }
  }, [confirming]);

  function cancel() {
    returnFocusRef.current = true;
    setConfirming(false);
  }

  function onConfirmKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      // Escape backs out of the confirmation only; the enclosing detail's
      // dialog handler skips this group (data-dialog-escape="ignore").
      e.stopPropagation();
      cancel();
    }
  }

  // Whether or not the delete succeeds, the confirm bar goes away; on success
  // the container unmounts this (keyed by place id) anyway.
  async function confirmDelete() {
    try {
      await onDelete();
    } finally {
      returnFocusRef.current = true;
      setConfirming(false);
    }
  }

  if (!canModify) return <>{trailing}</>;

  if (confirming) {
    return (
      <div role="group" aria-label="Confirm delete" data-dialog-escape="ignore" onKeyDown={onConfirmKeyDown} style={{ display: "flex", alignItems: "center", gap: theme.space.md, flex: 1 }}>
        <span style={{ flex: 1, fontSize: theme.text.body, fontWeight: 700, color: theme.color.delay }}>Delete this place?</span>
        <Button ref={cancelRef} onClick={cancel} style={small}>Cancel</Button>
        <Button onClick={confirmDelete} variant="danger" style={small}>Delete</Button>
      </div>
    );
  }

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
