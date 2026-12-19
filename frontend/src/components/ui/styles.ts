import type { CSSProperties } from "react";
import { theme } from "../../theme";

/* The looks behind the primitives. Use the components; these functions are for
 * the few elements that must look like one but cannot be one: a <label> that
 * opens a file picker, a <code> box, a <button> that reads as a select. */

export type ButtonVariant = "primary" | "ghost" | "danger" | "row";
export type ButtonSize = "md" | "sm" | "xs";

const { space } = theme;

/** The smallest side of something a finger has to hit, in px. Goes with
 * `useNeedsTouchTargets`. */
export const TOUCH = 44;

const PADDING: Record<ButtonVariant, Record<ButtonSize, string>> = {
  primary: { md: "11px 22px", sm: `${space.sm}px 14px`, xs: `${space.xs}px 10px` },
  ghost: { md: "11px 18px", sm: `${space.sm}px ${space.lg}px`, xs: `${space.xs}px 10px` },
  danger: { md: "11px 16px", sm: `${space.sm}px ${space.lg}px`, xs: `${space.xs}px 10px` },
  row: { md: `${space.md}px 10px`, sm: `${space.md}px 10px`, xs: `${space.md}px 10px` },
};

const LOOK: Record<ButtonVariant, CSSProperties> = {
  primary: { background: theme.color.ink, color: theme.color.surface0, border: "none" },
  ghost: { background: theme.color.surface0, color: theme.color.ink, border: `1px solid ${theme.color.edge}` },
  danger: { background: theme.color.surface0, color: theme.color.delay, border: `1px solid ${theme.color.delay}` },
  /** A full-width pick in a list: left-aligned, regular weight. */
  row: { background: theme.color.surface0, color: theme.color.ink, border: `1px solid ${theme.color.edge}`, textAlign: "left", overflowWrap: "anywhere" },
};

export function buttonStyle(variant: ButtonVariant = "ghost", size: ButtonSize = "md"): CSSProperties {
  return {
    ...LOOK[variant],
    borderRadius: theme.radius.input,
    padding: PADDING[variant][size],
    fontFamily: theme.font.ui,
    fontWeight: variant === "row" ? 400 : 700,
    fontSize: theme.text.body,
    cursor: "pointer",
  };
}

export function controlStyle({ mono = false }: { mono?: boolean } = {}): CSSProperties {
  return {
    width: "100%",
    padding: `10px ${space.lg}px`,
    border: `1px solid ${theme.color.edge}`,
    borderRadius: theme.radius.input,
    fontFamily: mono ? theme.font.mono : theme.font.ui,
    fontSize: mono ? theme.text.small : theme.text.body,
    background: theme.color.surface0,
    color: theme.color.ink,
    boxSizing: "border-box",
  };
}
