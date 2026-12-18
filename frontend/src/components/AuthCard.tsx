import type { FormEvent, ReactNode } from "react";
import { inputStyle, theme } from "../theme";
import Wordmark from "./Wordmark";
import Button from "./ui/Button";

export interface AuthFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function AuthField({ id, label, value, onChange, type = "text", disabled, autoFocus }: AuthFieldProps) {
  return (
    <>
      <label htmlFor={id} style={{ fontSize: theme.text.small, fontWeight: 700, color: theme.color.textBody }}>{label}</label>
      <input
        id={id}
        type={type}
        style={inputStyle}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        autoFocus={autoFocus}
      />
    </>
  );
}

export interface AuthCardProps {
  /** The <form> aria-label, which is also its accessible name. */
  ariaLabel: string;
  heading: string;
  onSubmit: (e: FormEvent) => void;
  submitLabel: string;
  children: ReactNode;
  /** Rendered as a standardised role="alert" line below the fields. */
  error?: string | null;
  submitDisabled?: boolean;
  width?: number;
}

// The shared shell behind the three unauthenticated entry points (log in,
// first-run setup, and the public-route password gate): a centred card with the
// wordmark band, a heading, the caller's fields, one error line, and a submit
// button. Each page keeps its own submit logic.
export function AuthCard({
  ariaLabel,
  heading,
  onSubmit,
  submitLabel,
  children,
  error,
  submitDisabled,
  width = 360,
}: AuthCardProps) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: theme.color.pageBg }}>
      <form
        onSubmit={onSubmit}
        aria-label={ariaLabel}
        style={{ width, background: theme.color.surface0, border: theme.rule.edge }}
      >
        <div style={{ padding: `${theme.space.xl}px ${theme.space.xxl}px`, background: theme.color.ink }}>
          <Wordmark size="lg" />
        </div>
        <div style={{ padding: theme.space.xxl, display: "flex", flexDirection: "column", gap: 14 }}>
          <h1 style={{ margin: 0, fontFamily: theme.font.cond, fontSize: theme.text.title, fontWeight: 700 }}>{heading}</h1>
          {children}
          {error && <p role="alert" style={{ margin: 0, color: theme.color.dangerText, fontSize: theme.text.body }}>{error}</p>}
          <Button type="submit" variant="primary" style={{ marginTop: 4 }} disabled={submitDisabled}>{submitLabel}</Button>
        </div>
      </form>
    </div>
  );
}
