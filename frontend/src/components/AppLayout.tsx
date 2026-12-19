import type { ReactNode } from "react";
import { useIsMobile } from "../lib/useMediaQuery";
import { useSidebarWidth } from "../lib/layout";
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

  if (isMobile) {
    return (
      <div style={{ position: "relative", height: "100dvh", width: "100vw", background: theme.color.rail }}>
        {props.main}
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
          hidden={props.detail != null}
        >
          {props.sidebar}
        </BottomSheet>
        {props.detail}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: "100dvh", width: "100vw", background: theme.color.page }}>
      <aside
        style={{
          width: props.collapsed ? 0 : sidebarWidth,
          flex: "none",
          borderRight: props.collapsed ? "none" : theme.rule.edge,
          background: theme.color.surface0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          transition: "width .26s ease",
          zIndex: 1000,
        }}
      >
        {!props.collapsed && (
          <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            {/* The list stays mounted under the detail so its scroll position survives. */}
            <div
              inert={props.detail != null || undefined}
              aria-hidden={props.detail != null || undefined}
              style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", visibility: props.detail != null ? "hidden" : undefined }}
            >
              <SidebarHeader onCollapse={props.onCollapse} nav={nav} account={account} />
              {props.sidebar}
            </div>
            {props.detail != null && (
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>{props.detail}</div>
            )}
          </div>
        )}
      </aside>
      <main style={{ flex: 1, position: "relative", background: theme.color.rail }}>
        {props.main}
        {props.collapsed && (
          <button type="button" data-focus-id="list" onClick={props.onExpand} className="hover-btn" style={reopenBtn}>{props.reopenLabel}</button>
        )}
      </main>
    </div>
  );
}
