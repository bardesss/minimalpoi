import type { ComponentProps, ReactNode } from "react";
import { buttonStyle, type ButtonSize, type ButtonVariant } from "./styles";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** The action is running: disabled and announced as busy. */
  pending?: boolean;
  /** Replaces the label while pending. */
  pendingLabel?: ReactNode;
}

/** `type` defaults to "button", so only an explicit submit submits a form.
 * Hover and focus looks live in index.css, where reduced motion covers them. */
export default function Button({ variant = "ghost", size, pending = false, pendingLabel, type = "button", disabled, className, style, children, ...rest }: ButtonProps) {
  const inactive = disabled || pending;
  const hover = variant === "primary" ? "hover-btn-primary" : "hover-btn";
  return (
    <button
      {...rest}
      type={type}
      disabled={inactive}
      aria-busy={pending || undefined}
      className={className ? `${hover} ${className}` : hover}
      style={{ ...buttonStyle(variant, size), ...style, ...(inactive ? { opacity: 0.5, cursor: "not-allowed" } : {}) }}
    >
      {pending && pendingLabel != null ? pendingLabel : children}
    </button>
  );
}
