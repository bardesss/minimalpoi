import type { CSSProperties, ReactNode } from "react";
import { theme } from "../../theme";

/** The small capitals above a section. With `htmlFor` it labels a control. */
export default function SectionLabel({ htmlFor, style, children }: { htmlFor?: string; style?: CSSProperties; children: ReactNode }) {
  const look: CSSProperties = {
    display: "block",
    margin: `0 0 ${theme.space.md}px`,
    fontFamily: theme.font.cond,
    fontSize: theme.text.small,
    fontWeight: 700,
    letterSpacing: ".08em",
    textTransform: "uppercase",
    color: theme.color.inkMuted,
    ...style,
  };
  return htmlFor ? <label htmlFor={htmlFor} style={look}>{children}</label> : <p style={look}>{children}</p>;
}
