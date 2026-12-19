import type { CSSProperties } from "react";
import { moveFocusFromRetry } from "../../lib/moveFocus";
import { theme } from "../../theme";
import Button from "./Button";
import VisuallyHidden from "./VisuallyHidden";

/** One grey block, the size of what will stand there. Say what is loading in
 * the `role="status"` around it, as text and not as a label. */
export function SkeletonBar({ height, width, style }: { height: number; width?: number | string; style?: CSSProperties }) {
  return <div aria-hidden data-testid="skeleton-bar" className="skeleton" style={{ height, width, background: theme.color.rail, ...style }} />;
}

/** Rows the height of the ones to come, so the list does not jump. */
export function SkeletonRows({ count, height, gap = theme.space.md, label }: { count: number; height: number; gap?: number; label: string }) {
  return (
    <div role="status" style={{ display: "grid", gap }}>
      {Array.from({ length: count }, (_, i) => <SkeletonBar key={i} height={height} />)}
      <VisuallyHidden>{label}</VisuallyHidden>
    </div>
  );
}

/** `what` with its article: "the tags". */
export function ListError({ what, onRetry, retrying }: { what: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: theme.space.md }}>
      <p role="alert" style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkSoft }}>Couldn't load {what}.</p>
      <Button size="sm" onClick={(e) => { onRetry(); moveFocusFromRetry(e.currentTarget); }} pending={retrying} pendingLabel="Retrying…">Retry</Button>
    </div>
  );
}
