import type { ReactNode } from "react";
import { useIsMobile } from "../lib/useMediaQuery";
import { useSidebarWidth } from "../lib/layout";
import { byFocusId, moveFocus } from "../lib/moveFocus";
import { theme } from "../theme";
import SidebarHeader from "./Sidebar/SidebarHeader";
import AccountMenu from "./AccountMenu";
import BottomSheet from "./BottomSheet";
import NavToggle from "./NavToggle";

export interface AppLayoutProps {
  routesEnabled: boolean;
  sheetLabel: string;
  collapsed: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  reopenLabel: string;
  sidebar: ReactNode;
  main: ReactNode;
  account: { username: string; role: string; onLogout: () => void; onOpenSettings: () => void; updateAvailable: boolean };
  /** How much the list shows, for the sheet header: "47 places", "12 of 47". */
  sheetCount?: string;
  /** A selected place's detail view. Mobile: replaces the list sheet (which
   * stays mounted, hidden). Desktop: replaces the list inside the sidebar. */
  detail?: ReactNode;
  /** Phones only: the list sheet makes room for the map, and comes back as it was. */
  sheetAway?: boolean;
}

const reopenBtn = {
  position: "absolute", top: 16, left: 16, zIndex: 1100, background: theme.color.surface0,
  border: theme.rule.edge, padding: "10px 14px",
  fontFamily: theme.font.ui, fontWeight: 700, fontSize: theme.text.body, cursor: "pointer",
} as const;

function CountBadge({ text }: { text: string }) {
  return (
    <span style={{ fontVariantNumeric: "tabular-nums", fontSize: theme.text.small, fontWeight: 700, color: theme.color.inkSoft, whiteSpace: "nowrap" }}>
      {text}
    </span>
  );
}

export default function AppLayout(props: AppLayoutProps) {
  const isMobile = useIsMobile();
  // Give the POI grid's 3rd column (see PoiList) room on very wide screens.
  const sidebarWidth = useSidebarWidth();
  const nav = props.routesEnabled ? <NavToggle /> : null;
  const account = <AccountMenu {...props.account} />;

  // Either button is out of reach once it is pressed, and the other one takes over.
  function collapse() {
    props.onCollapse();
    moveFocus(() => byFocusId("list"), { leaving: document.activeElement?.closest('[data-focus-id="collapse"]') });
  }
  function expand() {
    props.onExpand();
    moveFocus(() => [...byFocusId("collapse"), ...byFocusId("list")]);
  }

  // One tree for both widths. With two, turning a phone would rebuild the list
  // and the map, and lose everything that is open or typed in them.
  return (
    <div style={{ position: "relative", display: "flex", height: "100dvh", width: "100vw", background: isMobile ? theme.color.rail : theme.color.page }}>
      <BottomSheet
        label={props.sheetLabel}
        initial="half"
        headerLeft={nav ?? undefined}
        headerRight={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            {props.sheetCount != null && <CountBadge text={props.sheetCount} />}
            {account}
          </span>
        }
        hidden={props.detail != null || props.sheetAway}
        column={isMobile ? undefined : {
          width: sidebarWidth,
          collapsed: props.collapsed,
          header: <SidebarHeader onCollapse={collapse} nav={nav} account={account} />,
          cover: props.detail,
        }}
      >
        {props.sidebar}
      </BottomSheet>
      <main style={{ ...(isMobile ? { position: "absolute", inset: 0 } : { position: "relative", flex: 1 }), background: theme.color.rail }}>
        {props.main}
        {!isMobile && props.collapsed && (
          <button type="button" data-focus-id="list" onClick={expand} className="hover-btn" style={reopenBtn}>{props.reopenLabel}</button>
        )}
      </main>
      {isMobile && props.detail}
    </div>
  );
}
