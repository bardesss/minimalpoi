import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { theme } from "../theme";
import Button from "./ui/Button";
import { useNeedsTouchTargets } from "../lib/useNeedsTouchTargets";
import { TOUCH } from "./ui/styles";
import Panel from "./ui/Panel";

export interface MenuItem {
  key: string;
  label: ReactNode;
  onSelect: () => void;
  /** Destructive action: rendered in the danger colour. */
  danger?: boolean;
  /** One of a few options that exclude each other: whether it is the current one. */
  checked?: boolean;
}

/**
 * Menu button implementing the WAI-ARIA menu pattern: keyboard-openable,
 * roving focus with wrap, Escape-to-close + return focus, select-to-run.
 */
export default function MenuButton({
  label,
  ariaLabel,
  menuLabel,
  items,
  triggerStyle,
  placement = "below",
  heading,
  align = "right",
}: {
  label: ReactNode;
  ariaLabel?: string;
  menuLabel: string;
  items: MenuItem[];
  triggerStyle?: CSSProperties;
  placement?: "below" | "above";
  /** Rendered at the top of the open menu, not a menuitem, not focusable.
   * Visual only (aria-hidden): put anything a screen reader needs in `menuLabel`. */
  heading?: ReactNode;
  /** Which trigger edge the menu hangs from: "right" grows leftward (default),
   * "left" grows rightward — for a trigger near the left edge of a clipping box. */
  align?: "left" | "right";
}) {
  const touch = useNeedsTouchTargets();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Move DOM focus to the active item whenever the menu is open (roving focus).
  useEffect(() => {
    if (open) itemRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  // Close on any press outside the trigger + menu. The backdrop below can't do
  // this alone: inside a transformed ancestor (the mobile bottom sheet) its
  // `position: fixed` is scoped to that ancestor, so a tap on the map would
  // miss it. Capture phase, so handlers that stop propagation can't swallow it.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  function openAt(index: number) {
    setActiveIndex(index);
    setOpen(true);
  }
  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }
  function select(item: MenuItem) {
    close();
    item.onSelect();
  }

  function onTriggerKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openAt(0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAt(items.length - 1);
    }
  }
  function onMenuKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(items.length - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      // Keep Escape from also closing an enclosing dialog (useDialog listens on document).
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close(false); // let focus move on naturally
    }
  }

  return (
    <div ref={rootRef} style={{ position: "relative" }}>
      <Button
        ref={triggerRef}
        size="sm"
        aria-label={ariaLabel}
        style={triggerStyle ?? { whiteSpace: "nowrap" }}
        onClick={() => (open ? close() : openAt(0))}
        onKeyDown={onTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {label}
      </Button>
      {open && (
        <>
          <div onClick={() => close(false)} style={{ position: "fixed", inset: 0, zIndex: 10 }} />
          <Panel
            edge="ink"
            role="menu"
            className="on-paper"
            aria-label={menuLabel}
            onKeyDown={onMenuKeyDown}
            style={{
              position: "absolute",
              ...(align === "left" ? { left: 0 } : { right: 0 }),
              ...(placement === "above" ? { bottom: "calc(100% + 4px)" } : { top: "calc(100% + 4px)" }),
              zIndex: 11,
              display: "flex",
              flexDirection: "column",
              minWidth: 150,
              overflow: "hidden",
            }}
          >
            {heading != null && (
              <div aria-hidden style={{ padding: "10px 12px 8px", borderBottom: `1px solid ${theme.color.line}` }}>{heading}</div>
            )}
            {items.map((item, i) => (
              <button
                key={item.key}
                ref={(el) => { itemRefs.current[i] = el; }}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                tabIndex={i === activeIndex ? 0 : -1}
                className="hover-row"
                onClick={() => select(item)}
                style={{ textAlign: "left", minHeight: touch ? TOUCH : undefined, padding: touch ? `${theme.space.lg}px ${theme.space.lg}px` : `${theme.space.md}px ${theme.space.lg}px`, background: "transparent", border: "none", cursor: "pointer", fontFamily: theme.font.ui, fontSize: theme.text.body, fontWeight: 600, color: item.danger ? theme.color.delay : theme.color.ink }}
              >
                {item.checked !== undefined && <span aria-hidden style={{ display: "inline-block", width: 20 }}>{item.checked ? "✓" : ""}</span>}
                {item.label}
              </button>
            ))}
          </Panel>
        </>
      )}
    </div>
  );
}
