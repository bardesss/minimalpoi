import type { CSSProperties, ReactNode } from "react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { TOUCH } from "./styles";

/** A tick box with its text. The whole line is the target. */
export default function Checkbox({ checked, onChange, style, children, ...aria }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  style?: CSSProperties;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const touch = useNeedsTouchTargets();
  return (
    <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body, color: theme.color.ink, overflowWrap: "anywhere", ...(touch && { minHeight: TOUCH }), ...style }}>
      <input {...aria} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ flex: "none", ...(touch && { width: 20, height: 20, margin: 0 }) }} />
      <span style={{ minWidth: 0 }}>{children}</span>
    </label>
  );
}
