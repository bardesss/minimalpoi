import type { CSSProperties, ReactNode } from "react";
import { theme } from "../../theme";

/** What a control needs to belong to its field. Spread it onto the control. */
export interface FieldControl {
  id: string;
  invalid?: boolean;
  "aria-describedby"?: string;
}

/** The caption above a control. Without `htmlFor` it captions a group and renders a span. */
export function FieldLabel({ htmlFor, style, children }: { htmlFor?: string; style?: CSSProperties; children: ReactNode }) {
  const look: CSSProperties = { fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink, marginBottom: theme.space.sm, display: "block", ...style };
  return htmlFor ? <label htmlFor={htmlFor} style={look}>{children}</label> : <span style={look}>{children}</span>;
}

/** `role` follows how the message arrives: "alert" for a failed submit, "status" for a lookup. */
export function FieldError({ id, role = "alert", style, children }: { id?: string; role?: "alert" | "status"; style?: CSSProperties; children: ReactNode }) {
  return <div id={id} role={role} style={{ fontSize: theme.text.small, color: theme.color.delay, ...style }}>{children}</div>;
}

/** Label, control and error. The control comes from a function rather than a
 * context, so its id cannot leak into another input nested inside it. */
export function Field({ id, label, error, hint, style, children }: { id: string; label: ReactNode; error?: ReactNode; /** What the field expects. The error takes its place. */ hint?: ReactNode; style?: CSSProperties; children: (control: FieldControl) => ReactNode }) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const plain: FieldControl = hint ? { id, "aria-describedby": hintId } : { id };
  return (
    <div style={style}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(error ? { id, invalid: true, "aria-describedby": errorId } : plain)}
      {hint && !error && <div id={hintId} style={{ marginTop: theme.space.xs, fontSize: theme.text.small, color: theme.color.inkSoft }}>{hint}</div>}
      {error && <FieldError id={errorId} style={{ marginTop: theme.space.xs }}>{error}</FieldError>}
    </div>
  );
}
