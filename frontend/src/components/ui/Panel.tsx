import type { ComponentProps } from "react";
import { theme } from "../../theme";

const BORDER = { ink: theme.rule.edge, line: theme.rule.line, none: undefined };

export interface PanelProps extends ComponentProps<"div"> {
  /** "ink" for anything that floats over the page (dialogs, menus, the legend),
   * "line" for a box within it, "none" when the call site draws its own. */
  edge?: keyof typeof BORDER;
}

/** A white surface. Depth comes from the edge, there are no shadows. It sets its
 * own text colour because it can open from inside a Band. */
export default function Panel({ edge = "line", style, ...rest }: PanelProps) {
  return <div {...rest} style={{ background: theme.color.surface0, color: theme.color.ink, border: BORDER[edge], ...style }} />;
}
