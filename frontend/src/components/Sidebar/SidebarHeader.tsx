import type { ReactNode } from "react";
import { theme } from "../../theme";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { TOUCH } from "../ui/styles";
import Wordmark from "../Wordmark";
import Band from "../ui/Band";

export default function SidebarHeader({ onCollapse, nav, account }: { onCollapse: () => void; nav?: ReactNode; account?: ReactNode }) {
  const size = useNeedsTouchTargets() ? TOUCH : 36;
  return (
    <Band style={{ display: "flex", alignItems: "center", gap: 10, padding: `${theme.space.lg}px 20px` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Wordmark />
      </div>
      {nav}
      {account}
      <button type="button" data-focus-id="collapse" aria-label="Collapse panel" onClick={onCollapse} style={{ flex: "none", width: size, height: size, background: "transparent", border: `1px solid ${theme.color.edge}`, color: theme.color.onBand, cursor: "pointer" }}>«</button>
    </Band>
  );
}
