import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import ConfirmBar from "./ConfirmBar";

/** Asks before a form drops what was typed in it. Use `requestClose` for every
 * way out, and show `question` in place of the form's buttons, which stay in
 * view however far the form is scrolled. */
export function useDiscardQuestion({ dirty, onClose, returnTo }: {
  dirty: boolean;
  onClose: () => void;
  /** Gets the focus after "Cancel" when the button that had it was replaced. */
  returnTo: () => HTMLElement | null;
}): { requestClose: () => void; question: ReactNode | null } {
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Saved or undone while it was asked: nothing left to ask about.
  if (asking && !dirty) setAsking(false);

  function requestClose() {
    if (!dirty) onClose();
    // Asked already, and closing again from outside the question: back to it.
    else if (asking) ref.current?.querySelector("button")?.focus();
    else setAsking(true);
  }
  function keepEditing() {
    flushSync(() => setAsking(false));
    // ConfirmBar returns the focus, unless it came from a button it replaced.
    if (document.activeElement === document.body) returnTo()?.focus();
  }

  const question = asking ? (
    <div ref={ref}>
      <ConfirmBar question="Discard changes?" confirmLabel="Discard" onConfirm={onClose} onCancel={keepEditing} />
    </div>
  ) : null;
  return { requestClose, question };
}
