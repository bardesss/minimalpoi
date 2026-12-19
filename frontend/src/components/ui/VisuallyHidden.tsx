import type { ReactNode } from "react";

/** Text for a screen reader only. Unlike an `aria-label` on a live region, it is
 * read by every one of them. */
export default function VisuallyHidden({ children }: { children: ReactNode }) {
  return (
    <span style={{ position: "absolute", width: 1, height: 1, margin: -1, padding: 0, border: 0, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}
