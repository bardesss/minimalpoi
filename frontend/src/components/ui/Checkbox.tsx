import type { CSSProperties, ReactNode } from "react";
import { theme } from "../../theme";

/** A tick box with its text. The whole line is the target. */
export default function Checkbox({ checked, onChange, style, children, ...aria }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  style?: CSSProperties;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body, color: theme.color.ink, overflowWrap: "anywhere", ...style }}>
      <input {...aria} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ flex: "none" }} />
      <span style={{ minWidth: 0 }}>{children}</span>
    </label>
  );
}
