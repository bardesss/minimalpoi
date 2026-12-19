import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { moveFocus } from "../../lib/moveFocus";
import { theme } from "../../theme";
import Button from "./Button";

/** The same button in the other rows, nearest first and the ones below before
 * the ones above. Rows opt in with `data-row-action`, one value per list. */
function sameInOtherRows(opener: Element | null): Element[] {
  const action = opener?.getAttribute("data-row-action");
  if (!opener || action == null) return [];
  const all = [...document.querySelectorAll(`[data-row-action="${action}"]`)];
  const own = all.indexOf(opener);
  return [...all.slice(own + 1), ...all.slice(0, own).reverse()];
}

/** Asks before something is deleted, in place, naming what goes with it. The
 * safe choice has the focus. Focus goes back to where it came from, provided
 * the button that opened this is still there: keep it mounted. When that button
 * is deleted too, focus goes to the same one in the next or the previous row
 * (see `data-row-action`), and then to `focusAfter`. */
export default function ConfirmBar({ question, detail, confirmLabel, onConfirm, onCancel, pending = false, takeFocus = true, focusAfter }: {
  question: string;
  detail?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** The action is running, and can no longer be called off. */
  pending?: boolean;
  /** False when it opens late and the user has gone on with something else. It
   * is announced instead. */
  takeFocus?: boolean;
  /** Where the focus goes after the confirmation, best first. */
  focusAfter?: () => (Element | null | undefined)[];
}) {
  const id = useId();
  const barRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<Element | null>(null);
  // Read when confirmed: by the time this closes the row may be gone.
  const otherRowsRef = useRef<Element[] | null>(null);
  const focusAfterRef = useRef(focusAfter);
  focusAfterRef.current = focusAfter;
  const takeFocusRef = useRef(takeFocus);

  useLayoutEffect(() => {
    const bar = barRef.current;
    // Without the focus, what has it now is not what opened this.
    const cameFrom = takeFocusRef.current ? document.activeElement : null;
    openerRef.current = cameFrom;
    if (takeFocusRef.current) cancelRef.current?.focus();
    return () => {
      // Only when the focus would be lost, not when the user went elsewhere.
      const now = document.activeElement;
      const held = bar?.contains(now) || now === document.body;
      if (!held) return;
      const otherRows = otherRowsRef.current;
      if (otherRows || !cameFrom) moveFocus(() => [...(otherRows ?? []), ...(focusAfterRef.current?.() ?? []), cameFrom]);
      else if (cameFrom instanceof HTMLElement && cameFrom.isConnected) cameFrom.focus();
    };
  }, []);

  function confirm() {
    otherRowsRef.current = sameInOtherRows(openerRef.current);
    onConfirm();
  }

  function cancel() {
    otherRowsRef.current = null;
    onCancel();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    // Backs out of this question only; the dialog around it skips this group
    // (data-dialog-escape="ignore").
    e.stopPropagation();
    if (!pending) cancel();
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
      <span id={`${id}-question`} role={takeFocus ? undefined : "alert"} style={{ fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink, overflowWrap: "anywhere" }}>{question}</span>
      {detail && <span id={`${id}-detail`} style={{ fontSize: theme.text.small, color: theme.color.inkSoft, overflowWrap: "anywhere" }}>{detail}</span>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md, marginTop: theme.space.xs }}>
        <Button ref={cancelRef} onClick={cancel} disabled={pending} size="sm" style={{ minHeight: 44 }}>Cancel</Button>
        <Button onClick={confirm} pending={pending} variant="danger" size="sm" style={{ minHeight: 44 }}>{confirmLabel}</Button>
      </div>
    </div>
  );
}
