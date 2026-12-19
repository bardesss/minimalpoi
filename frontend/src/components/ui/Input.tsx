import type { ComponentProps, CSSProperties } from "react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { controlStyle, TOUCH } from "./styles";

interface ControlProps {
  /** Marks the value as wrong, for sighted users and screen readers alike. */
  invalid?: boolean;
}

const invalidStyle = (invalid?: boolean): CSSProperties => (invalid ? { border: `1px solid ${theme.color.delay}` } : {});

const touchStyle = (touch: boolean): CSSProperties => (touch ? { minHeight: TOUCH } : {});

export function Input({ mono, invalid, style, ...rest }: ComponentProps<"input"> & ControlProps & { mono?: boolean }) {
  const touch = useNeedsTouchTargets();
  return <input {...rest} aria-invalid={invalid || undefined} style={{ ...controlStyle({ mono }), ...touchStyle(touch), ...invalidStyle(invalid), ...style }} />;
}

export function Select({ invalid, style, ...rest }: ComponentProps<"select"> & ControlProps) {
  const touch = useNeedsTouchTargets();
  return <select {...rest} aria-invalid={invalid || undefined} style={{ ...controlStyle(), ...touchStyle(touch), ...invalidStyle(invalid), ...style }} />;
}

export function Textarea({ invalid, style, ...rest }: ComponentProps<"textarea"> & ControlProps) {
  return <textarea {...rest} aria-invalid={invalid || undefined} style={{ ...controlStyle(), resize: "vertical", lineHeight: 1.5, ...invalidStyle(invalid), ...style }} />;
}
