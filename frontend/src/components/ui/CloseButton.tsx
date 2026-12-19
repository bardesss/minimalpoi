import type { CSSProperties } from "react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { TOUCH } from "./styles";

export interface CloseButtonProps {
  onClick: () => void;
  /** Width and height in px with a mouse. A finger always gets 44. */
  size?: number;
  /** An ink outline on white, for a button that floats over a photo or map. */
  framed?: boolean;
  style?: CSSProperties;
}

export default function CloseButton({ onClick, size: mouseSize = 30, framed = false, style }: CloseButtonProps) {
  const size = useNeedsTouchTargets() ? TOUCH : mouseSize;
  const small = framed ? theme.text.lead : theme.text.body;
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      style={{
        width: size,
        height: size,
        flex: "none",
        border: framed ? `1px solid ${theme.color.ink}` : "none",
        background: framed ? theme.color.surface0 : theme.color.rail,
        color: framed ? theme.color.ink : theme.color.inkSoft,
        fontSize: size >= 38 ? theme.text.title : small,
        cursor: "pointer",
        ...style,
      }}
    >
      ×
    </button>
  );
}
