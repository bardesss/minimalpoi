import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";
import { theme } from "../theme";
import { useSheetDrag } from "./useSheetDrag";
import type { HeldSnap, Snap } from "./useSheetDrag";
import { useMapInset } from "../map/useMapInsets";
import { SheetRaiseContext } from "./sheetContext";

// Header slots are centred by stretching them over the row, not with a
// transform: a transform would make each slot a stacking context and the
// containing block of a fixed menu backdrop inside it.
const slot: CSSProperties = { position: "absolute", top: 0, bottom: 0, display: "flex", alignItems: "center" };

// Presses inside a slot (a menu backdrop, padding, a count badge) never start a
// drag or a tap-to-cycle; only the row around the grip does.
const SNAP_INDEX: Record<Snap, number> = { peek: 0, half: 1, full: 2 };

/** What the sheet is on desktop: a column beside the map. */
export interface SheetColumn {
  width: number;
  /** Takes no room, and keeps its content mounted. */
  collapsed: boolean;
  /** In place of the row with the grip. */
  header: ReactNode;
  /** Covers the header and the content, which stay mounted under it. */
  cover?: ReactNode;
}

/** The row with the grip. Fits the navigation, which is 44 px inside its border. */
const HANDLE_H = 52;

const noRaise = () => {};

const stopDrag = (e: PointerEvent) => e.stopPropagation();

/**
 * Map-first bottom sheet. The map stays fully interactive above it; only the
 * handle/header is a drag surface, so the inner list scrolls without fighting
 * the drag. Snaps to peek / half / full on release.
 *
 * With `column` the same elements are a column instead, so the content keeps its
 * state (an open dialog, what was typed) when a phone is turned.
 */
export default function BottomSheet({
  children,
  initial = "half",
  heldSnap,
  label,
  headerLeft,
  headerRight,
  insetKey = "bottom-sheet",
  hidden = false,
  handleLabel = "Drag to resize list",
  column,
}: {
  children: ReactNode;
  initial?: Snap;
  /** The height and its setter, for a sheet that has to come back as it was. */
  heldSnap?: HeldSnap;
  label?: string;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  /** Map-inset registry key; a second sheet needs its own. */
  insetKey?: string;
  /** Keep the sheet mounted (its snap survives) but invisible, inert and not covering the map. */
  hidden?: boolean;
  handleLabel?: string;
  column?: SheetColumn;
}) {
  const { translate, restTranslate, dragging, handlers, snap, raiseTo, cycle, step } = useSheetDrag(initial, heldSnap);

  function onGripKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") cycle();
    else if (e.key === "ArrowUp") step(1);
    else if (e.key === "ArrowDown") step(-1);
    else return;
    e.preventDefault();
  }

  // The sheet is a full-height element pushed DOWN by `translate`, so the part
  // on screen is only `viewport - translate`. Size the content area to exactly
  // that (minus the handle) so the list scrolls within the visible region at
  // every snap — otherwise its scroll viewport hangs below the fold and the
  // visible slice can't be scrolled. Recomputes whenever `translate` changes
  // (drag / snap / resize all update it).
  const viewport = typeof window === "undefined" ? 800 : window.innerHeight;
  const contentHeight = Math.max(viewport - translate - HANDLE_H, 0);

  // Tell the map how much of it the sheet covers at rest, so the camera frames
  // the visible part. Uses the settled snap, not the live finger position.
  useMapInset(insetKey, hidden || column ? null : { bottom: Math.max(viewport - restTranslate, 0) });

  const covered = column != null && (column.collapsed || column.cover != null);

  return (
    <section
      role={column ? "complementary" : undefined}
      aria-label={column ? undefined : label}
      inert={(!column && hidden) || undefined}
      aria-hidden={(!column && hidden) || undefined}
      style={column ? {
        position: "relative",
        flex: "none",
        width: column.collapsed ? 0 : column.width,
        overflow: "hidden",
        background: theme.color.surface0,
        transition: "width .26s ease",
        zIndex: 1000,
      } : {
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        // Dynamic viewport height matches window.innerHeight (used for
        // contentHeight); plain 100vh is the URL-bar-hidden height and would
        // leave the footer floating a URL-bar's height above the real bottom.
        height: "100dvh",
        zIndex: 1000,
        transform: `translateY(${translate}px)`,
        transition: dragging ? "none" : "transform .28s cubic-bezier(.32,.72,0,1)",
        background: theme.color.surface0,
        borderTop: theme.rule.edge,
        visibility: hidden ? "hidden" : undefined,
        pointerEvents: hidden ? "none" : undefined,
      }}
    >
      <div
        inert={covered || undefined}
        aria-hidden={covered || undefined}
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          // Its own width, so a collapse does not squeeze the content.
          ...(column && { width: column.width, borderRight: theme.rule.edge }),
          visibility: covered ? "hidden" : undefined,
        }}
      >
        {/* The row is the drag surface but carries no role: separator children are
            presentational, which would hide the nav/account controls in the slots
            from assistive tech. Only the grip is the labelled separator. */}
        {column ? column.header : <div
          {...handlers}
          data-testid="sheet-handle"
          style={{
            position: "relative",
            // Own stacking layer above the content, so a menu opened from a slot
            // paints over the search box, the list rows and the sticky day strip
            // (z-index 2) below.
            zIndex: 3,
            flex: "none",
            minHeight: HANDLE_H,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "grab",
            touchAction: "none",
            userSelect: "none",
            WebkitUserSelect: "none",
          }}
        >
          {headerLeft && (
            <span onPointerDown={stopDrag} style={{ ...slot, left: 16 }}>{headerLeft}</span>
          )}
          <div
            role="separator"
            aria-label={handleLabel}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={2}
            aria-valuenow={SNAP_INDEX[snap]}
            aria-valuetext={snap}
            tabIndex={0}
            onKeyDown={onGripKeyDown}
            style={{ width: 40, height: 5, background: theme.color.edge }}
          />
          {headerRight && (
            <span onPointerDown={stopDrag} style={{ ...slot, right: 16 }}>{headerRight}</span>
          )}
        </div>}
        <SheetRaiseContext.Provider value={column ? noRaise : raiseTo}>
          <div style={{ ...(column ? { flex: 1 } : { height: contentHeight, overflow: "hidden" }), minHeight: 0, display: "flex", flexDirection: "column" }}>{children}</div>
        </SheetRaiseContext.Provider>
      </div>
      {column?.cover != null && !column.collapsed && (
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: column.width, borderRight: theme.rule.edge, display: "flex", flexDirection: "column" }}>{column.cover}</div>
      )}
    </section>
  );
}
