import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { DropQuestion } from "../../lib/unsavedInput";
import ConfirmBar from "./ConfirmBar";

const CHANGES: DropQuestion = { question: "Discard changes?", confirmLabel: "Discard" };

/** Asks before a form drops what was typed in it. Use `requestClose` for every
 * way out, `discardFirst` for anything else that takes the form's place, and
 * show `question` in place of the form's buttons, which stay in view however
 * far the form is scrolled. */
export function useDiscardQuestion({ dirty, about = CHANGES, onClose, returnTo }: {
  dirty: boolean;
  /** When it is about something other than changes. */
  about?: DropQuestion;
  onClose?: () => void;
  /** Gets the focus after "Cancel" when the button that had it was replaced. */
  returnTo: () => HTMLElement | null;
}): { requestClose: () => void; discardFirst: (next: () => void) => void; question: ReactNode | null } {
  // What was asked for: to close, or something else with the button for it.
  const [asking, setAsking] = useState<"close" | { next: () => void; pressed: Element | null } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Saved or undone while it was asked: nothing left to ask about.
  if (asking && !dirty) setAsking(null);

  function ask(what: NonNullable<typeof asking>) {
    setAsking(what);
    // Asked already, and again from outside the question: back to it.
    if (asking) ref.current?.querySelector("button")?.focus();
  }
  function requestClose() {
    if (!dirty) onClose?.();
    else ask("close");
  }
  function discardFirst(next: () => void) {
    if (!dirty) next();
    else ask({ next, pressed: document.activeElement });
  }
  function discard() {
    if (!asking || asking === "close") return onClose?.();
    const { next, pressed } = asking;
    flushSync(() => setAsking(null));
    // As if it was pressed just now: what opens takes the focus from this
    // button, and gives it back.
    if (pressed instanceof HTMLElement) pressed.focus();
    next();
  }
  function keepEditing() {
    flushSync(() => setAsking(null));
    // ConfirmBar returns the focus, unless it came from a button it replaced.
    if (document.activeElement === document.body) returnTo()?.focus();
  }

  const question = asking ? (
    <div ref={ref}>
      <ConfirmBar {...about} onConfirm={discard} onCancel={keepEditing} />
    </div>
  ) : null;
  return { requestClose, discardFirst, question };
}
