import type { ComponentProps, ReactNode } from "react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { buttonStyle, TOUCH, type ButtonSize, type ButtonVariant } from "./styles";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** The action is running: a press does nothing, and it is announced as busy.
   * The button is not `disabled`, because that takes the keyboard focus away. */
  pending?: boolean;
  /** Replaces the label while pending. */
  pendingLabel?: ReactNode;
}

/** `type` defaults to "button", so only an explicit submit submits a form.
 * Hover and focus looks live in index.css, where reduced motion covers them. */
export default function Button({ variant = "ghost", size, pending = false, pendingLabel, type = "button", disabled, onClick, className, style, children, ...rest }: ButtonProps) {
  const touch = useNeedsTouchTargets();
  const inactive = disabled || pending;
  const hover = variant === "primary" ? "hover-btn-primary" : "hover-btn";
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={pending || undefined}
      {...(pending ? { "aria-disabled": true } : {})}
      // Also stops a submit, and Enter in a field, which presses the submit button.
      onClick={pending ? (e) => { e.preventDefault(); e.stopPropagation(); } : onClick}
      className={className ? `${hover} ${className}` : hover}
      style={{ ...buttonStyle(variant, size), ...style, ...(touch && { minHeight: TOUCH, minWidth: TOUCH }), ...(inactive ? { opacity: 0.5, cursor: "not-allowed" } : {}) }}
    >
      {pending && pendingLabel != null ? pendingLabel : children}
    </button>
  );
}
