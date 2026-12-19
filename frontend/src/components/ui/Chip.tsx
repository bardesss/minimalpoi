import type { ComponentProps, CSSProperties } from "react";
import { readableOn } from "../../lib/contrast";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { buttonStyle, TOUCH } from "./styles";

interface ChipProps extends ComponentProps<"button"> {
  selected: boolean;
}

function ChipButton({ selected, look, disabled, style, ...rest }: ChipProps & { look: CSSProperties }) {
  const touch = useNeedsTouchTargets();
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled}
      aria-pressed={selected}
      style={{ ...look, ...(touch && { minHeight: TOUCH, minWidth: TOUCH }), ...style, ...(disabled ? { opacity: 0.5, cursor: "not-allowed" } : {}) }}
    />
  );
}

/** One option out of a few, such as an image format or an expiry. */
export function ChoiceChip(props: ChipProps) {
  const look = { ...buttonStyle("ghost", "sm"), ...(props.selected ? { border: `1px solid ${theme.color.ink}`, background: theme.color.rail } : {}) };
  return <ChipButton {...props} look={look} />;
}

/** A filter that fills with its own colour while it is on. With `color` it
 * also shows a swatch, so the colour reads while the filter is off. */
export function FilterChip({ color, roomy = false, children, ...props }: ChipProps & { color?: string; /** Larger tap target for the scrolling row on phones. */ roomy?: boolean }) {
  const fill = color ?? theme.color.ink;
  const look: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: theme.space.sm,
    padding: roomy ? "9px 14px" : "6px 11px",
    borderRadius: theme.radius.pill,
    border: `1px solid ${props.selected ? theme.color.ink : theme.color.edge}`,
    background: props.selected ? fill : theme.color.surface0,
    color: props.selected ? readableOn(fill) : theme.color.inkMuted,
    fontFamily: theme.font.ui,
    fontSize: roomy ? theme.text.body : theme.text.small,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
    flex: "none",
  };
  return (
    <ChipButton {...props} className="filter-chip" look={look}>
      {color && <span style={{ width: 8, height: 8, background: props.selected ? readableOn(color) : color, display: "inline-block", flex: "none" }} />}
      {children}
    </ChipButton>
  );
}
