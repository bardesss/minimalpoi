import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { moveFocus, REDRAW_MS } from "../../lib/moveFocus";
import { useUnsavedInput } from "../../lib/unsavedInput";

/** A form that opens in the page instead of in a dialog. The focus goes to its
 * first field, or to the form itself where a field would open the on-screen
 * keyboard. When it closes, the focus goes back to the button that opened it. */
export default function InlineForm({ label, returnTo, takeFocus = true, unsaved = false, style, children }: {
  label: string;
  /** Where the focus goes when the button that opened this was replaced by it, best first. */
  returnTo?: () => (Element | null | undefined)[];
  /** False for a form that is there without being asked for. */
  takeFocus?: boolean;
  /** Something was typed that closing the dialog around this would drop. */
  unsaved?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const returnToRef = useRef(returnTo);
  returnToRef.current = returnTo;
  const takeFocusRef = useRef(takeFocus);
  useUnsavedInput(unsaved);

  useLayoutEffect(() => {
    const form = ref.current;
    const now = document.activeElement;
    const opener = takeFocusRef.current && now !== document.body ? now : null;
    if (takeFocusRef.current) moveFocus(() => [form?.querySelector("input, select, textarea, button"), form], { leaving: opener });
    return () => {
      // Not when the user went elsewhere.
      if (!form?.contains(document.activeElement)) return;
      moveFocus(() => [...(opener?.isConnected ? [opener] : []), ...(returnToRef.current?.() ?? [])], { waitMs: REDRAW_MS });
    };
  }, []);

  return <div ref={ref} role="group" aria-label={label} tabIndex={-1} style={style}>{children}</div>;
}
