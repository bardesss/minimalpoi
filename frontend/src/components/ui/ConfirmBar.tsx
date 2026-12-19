import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { theme } from "../../theme";
import Button from "./Button";

/** Asks before something is deleted, in place, naming what goes with it. The
 * safe choice has the focus. Focus goes back to where it came from, provided
 * the button that opened this is still there: keep it mounted. */
export default function ConfirmBar({ question, detail, confirmLabel, onConfirm, onCancel, pending = false }: {
  question: string;
  detail?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** The action is running, and can no longer be called off. */
  pending?: boolean;
}) {
  const id = useId();
  const barRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const cameFrom = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      // Only when the focus would be lost, not when the user went elsewhere.
      const now = document.activeElement;
      const held = bar?.contains(now) || now === document.body;
      if (held && cameFrom instanceof HTMLElement && cameFrom.isConnected) cameFrom.focus();
    };
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    // Backs out of this question only; the dialog around it skips this group
    // (data-dialog-escape="ignore").
    e.stopPropagation();
    if (!pending) onCancel();
  }

  return (
    <div
      ref={barRef}
      role="group"
      aria-labelledby={`${id}-question`}
      aria-describedby={detail ? `${id}-detail` : undefined}
      data-dialog-escape="ignore"
      onKeyDown={onKeyDown}
      style={{ flex: "1 1 100%", minWidth: 0, display: "flex", flexDirection: "column", gap: theme.space.xs, fontFamily: theme.font.ui }}
    >
      <span id={`${id}-question`} style={{ fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink, overflowWrap: "anywhere" }}>{question}</span>
      {detail && <span id={`${id}-detail`} style={{ fontSize: theme.text.small, color: theme.color.inkSoft, overflowWrap: "anywhere" }}>{detail}</span>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md, marginTop: theme.space.xs }}>
        <Button ref={cancelRef} onClick={onCancel} disabled={pending} size="sm" style={{ minHeight: 44 }}>Cancel</Button>
        <Button onClick={onConfirm} pending={pending} variant="danger" size="sm" style={{ minHeight: 44 }}>{confirmLabel}</Button>
      </div>
    </div>
  );
}
