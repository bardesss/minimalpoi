import type { ReactNode } from "react";
import { theme } from "../../theme";
import Wordmark from "../Wordmark";

export default function SidebarHeader({ onCollapse, nav, account }: { onCollapse: () => void; nav?: ReactNode; account?: ReactNode }) {
  return (
    <div className="on-ink" style={{ display: "flex", alignItems: "center", gap: 10, padding: `${theme.space.lg}px 20px`, background: theme.color.ink }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Wordmark />
      </div>
      {nav}
      {account}
      <button type="button" aria-label="Collapse panel" onClick={onCollapse} style={{ flex: "none", width: 36, height: 36, background: "transparent", border: `1px solid ${theme.color.edge}`, color: theme.color.page, cursor: "pointer" }}>«</button>
    </div>
  );
}
