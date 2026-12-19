import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { stillAtKeyboard, type InputMark } from "../lib/inputMark";
import { moveFocusTo } from "../lib/moveFocus";
import { onSessionEnd } from "../lib/sessionEnd";
import { theme } from "../theme";

type ToastKind = "success" | "error";

export interface ToastOptions {
  action?: { label: string; onAction: () => void };
  durationMs?: number;
  /** Runs when the toast goes away by itself, so never after the action or `dismiss`. */
  onExpire?: () => void;
  /** Move focus to the action when this was pressed on the keyboard: the control
   * has gone, and Tab would start at the top again. Not when something else was
   * pressed since, or a person who is typing would press Undo. */
  focusAfter?: InputMark;
}
interface ToastItem extends ToastOptions {
  id: number;
  message: string;
  kind: ToastKind;
}
interface ToastApi {
  notify: (message: string, kind?: ToastKind, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DISMISS_MS = 2800;
/** Pointer or focus on a toast holds it, but not past this. */
const MAX_MS = 30_000;

type Close = (id: number) => ToastItem | undefined;

function ToastView({ toast, close }: { toast: ToastItem; close: Close }) {
  const { message, kind, action, durationMs = DISMISS_MS, focusAfter } = toast;
  const actionRef = useRef<HTMLButtonElement | null>(null);
  const onExpire = useCallback(() => {
    const button = actionRef.current;
    if (button && document.activeElement === button) moveFocusTo([], { leaving: button });
    close(toast.id)?.onExpire?.();
  }, [close, toast.id]);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const bornRef = useRef(Date.now());
  const leftRef = useRef(durationMs);

  useEffect(() => {
    const started = Date.now();
    const untilMax = Math.max(0, bornRef.current + MAX_MS - started);
    const timer = setTimeout(onExpire, held ? untilMax : Math.min(leftRef.current, untilMax));
    return () => {
      clearTimeout(timer);
      if (!held) leftRef.current -= Date.now() - started;
    };
  }, [held, onExpire]);

  useEffect(() => {
    if (focusAfter && stillAtKeyboard(focusAfter)) actionRef.current?.focus();
  }, [focusAfter]);

  return (
    <div
      data-toast
      className="on-inverse"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: theme.space.md,
        // Plain messages let clicks through to what they cover.
        pointerEvents: action ? "auto" : "none",
        maxWidth: 520,
        borderRadius: theme.radius.input,
        fontSize: theme.text.body,
        fontWeight: 700,
        color: theme.color.surface0,
        background: kind === "error" ? theme.color.delay : theme.color.ink,
        animation: "popIn .18s ease",
      }}
    >
      <span style={{ padding: action ? "10px 0 10px 16px" : "10px 16px", minWidth: 0, overflowWrap: "anywhere" }}>{message}</span>
      {action && (
        <button
          ref={actionRef}
          type="button"
          onClick={() => close(toast.id)?.action?.onAction()}
          style={{ flex: "none", minHeight: 44, padding: `0 ${theme.space.xl}px`, border: "none", background: "none", color: "inherit", font: "inherit", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  // The toasts still open. Whoever takes one out of here first (the action, the
  // timer or `dismiss`) decides how it ends; the others then do nothing.
  const openRef = useRef(new Map<number, ToastItem>());

  const close = useCallback<Close>((id) => {
    const toast = openRef.current.get(id);
    openRef.current.delete(id);
    if (toast) setToasts((cur) => cur.filter((t) => t.id !== id));
    return toast;
  }, []);

  useEffect(() => onSessionEnd(() => {
    for (const toast of [...openRef.current.values()]) if (toast.action) close(toast.id);
  }), [close]);

  const api = useMemo<ToastApi>(() => ({
    notify: (message, kind = "success", options = {}) => {
      const toast: ToastItem = { ...options, id: ++idRef.current, message, kind };
      openRef.current.set(toast.id, toast);
      setToasts((cur) => [...cur, toast]);
      return toast.id;
    },
    dismiss: (id) => { close(id); },
  }), [close]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        // Always in the page: a screen reader may miss a region that arrives
        // together with its first message.
        aria-live="polite"
        style={{
          position: "fixed",
          bottom: 22,
          left: theme.space.xl,
          right: theme.space.xl,
          zIndex: 4000,
          display: "flex",
          flexDirection: "column",
          gap: theme.space.md,
          alignItems: "center",
          pointerEvents: "none",
        }}
      >
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} close={close} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx;
}
