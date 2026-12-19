import { createPortal } from "react-dom";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { useDialog, type UseDialogOptions } from "../../lib/useDialog";
import { useIsMobile } from "../../lib/useMediaQuery";
import { theme } from "../../theme";
import Panel from "./Panel";

/** Below every other dialog: the page beside a docked column stays in use. */
const DOCKED_Z_INDEX = 1500;

type Name =
  | { /** The dialog's accessible name. */ label: string; labelledBy?: undefined }
  | { /** Id of the heading that names the dialog. */ labelledBy: string; label?: undefined };

export type ModalShellProps = Name & {
  onClose: () => void;
  children: ReactNode;
  /** Where the card goes:
   * - `center`: in the middle; the caller sizes it with `cardStyle`
   * - `sheet`: a bottom sheet on phones, a centred card on desktop
   * - `fullscreen`: fills a phone, a centred card on desktop
   * - `docked`: a bottom sheet on phones, the left column on desktop. The
   *   column is never modal. */
  layout?: "center" | "sheet" | "fullscreen" | "docked";
  /** False leaves the page behind the dialog in use: no tint, presses go
   * through, a press outside does not close it and Tab is not held. Escape and
   * Back still close it. */
  modal?: boolean;
  /** Card (or column) width in px on desktop, for every layout but `center`. */
  desktopWidth?: number;
  /** A docked column has its own, lower one. */
  zIndex?: number;
  /** Styles merged onto the card AFTER the shell's frame styles. */
  cardStyle?: CSSProperties;
  cardClassName?: string;
  dialogOptions?: Pick<UseDialogOptions, "manageHistory">;
  /**
   * Extra backdrop attributes (e.g. data-testid). The `data-*` pattern index
   * signature is needed because TypeScript only special-cases data attributes
   * on JSX intrinsics, not in a props object literal.
   */
  backdropProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string>;
  /** Rendered inside the backdrop after the card (a nested picker, a crosshair). */
  afterCard?: ReactNode;
};

const SHEET: CSSProperties = {
  width: "100%",
  maxWidth: "100%",
  maxHeight: "92vh",
  overflowY: "auto",
  paddingBottom: "env(safe-area-inset-bottom)",
  animation: "sheetUp .26s cubic-bezier(.32,.72,0,1)",
};
const FULLSCREEN: CSSProperties = { width: "100%", maxWidth: "100%", height: "100%", maxHeight: "100vh", overflowY: "auto", animation: "fadeIn .16s ease" };
const COLUMN: CSSProperties = { width: "100%", height: "100%", overflowY: "auto", borderRight: theme.rule.edge };

// The shared frame behind every dialog: portal to <body> (so `position: fixed`
// resolves against the viewport rather than a transformed ancestor, see PR
// #185), the backdrop, the card, and the useDialog wiring for Escape, focus and
// history. Every layout renders the same elements, so a dialog keeps what was
// typed in it when the width crosses the phone breakpoint.
export default function ModalShell({
  onClose,
  children,
  label,
  labelledBy,
  layout = "center",
  modal = true,
  desktopWidth,
  zIndex = 2100,
  cardStyle,
  cardClassName,
  dialogOptions,
  backdropProps,
  afterCard,
}: ModalShellProps) {
  const isMobile = useIsMobile();
  const column = layout === "docked" && !isMobile;
  const sheet = isMobile && (layout === "sheet" || layout === "docked");
  const fullscreen = isMobile && layout === "fullscreen";
  const isModal = modal && !column;

  const { dialogRef, onBackdropClick } = useDialog<HTMLDivElement>(onClose, { ...dialogOptions, closeOnBackdrop: isModal, trapFocus: isModal });

  const backdropStyle: CSSProperties = column
    ? { position: "fixed", top: 0, left: 0, bottom: 0, width: desktopWidth, zIndex: DOCKED_Z_INDEX }
    : {
        position: "fixed",
        inset: 0,
        zIndex,
        display: "flex",
        justifyContent: "center",
        alignItems: sheet ? "flex-end" : fullscreen ? "stretch" : "center",
        animation: "fadeIn .16s ease",
        ...(isModal ? { background: theme.scrim, backdropFilter: "blur(2px)" } : { pointerEvents: "none" }),
      };

  const frameStyle: CSSProperties = column ? COLUMN
    : sheet ? SHEET
    : fullscreen ? FULLSCREEN
    : layout === "center" ? {}
    : { width: desktopWidth, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto", animation: "popIn .2s ease" };

  return createPortal(
    <div {...backdropProps} onClick={onBackdropClick} style={backdropStyle}>
      <Panel
        ref={dialogRef}
        role="dialog"
        aria-modal={isModal}
        aria-label={label}
        aria-labelledby={labelledBy}
        edge={column || fullscreen ? "none" : "ink"}
        className={cardClassName}
        onClick={(e) => e.stopPropagation()}
        style={{ pointerEvents: "auto", ...frameStyle, ...cardStyle }}
      >
        {children}
      </Panel>
      {afterCard}
    </div>,
    document.body,
  );
}
