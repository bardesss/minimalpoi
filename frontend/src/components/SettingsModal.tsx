import { useState, type ComponentType } from "react";
import { useAuth } from "../auth/AuthContext";
import { theme } from "../theme";
import { useIsMobile } from "../lib/useMediaQuery";
import AboutSection from "./settings/AboutSection";
import ApiTokensSection from "./settings/ApiTokensSection";
import CategoriesSection from "./settings/CategoriesSection";
import BackupSection from "./settings/BackupSection";
import FeaturesSection from "./settings/FeaturesSection";
import ImportExportSection from "./settings/ImportExportSection";
import MapSection from "./settings/MapSection";
import PlaceSearchSection from "./settings/PlaceSearchSection";
import PreferencesSection from "./settings/PreferencesSection";
import TagsSection from "./settings/TagsSection";
import TeamsSection from "./settings/TeamsSection";
import UsersSection from "./settings/UsersSection";
import { useHorizontalWheel } from "../lib/useHorizontalWheel";
import CloseButton from "./ui/CloseButton";
import ModalShell from "./ui/ModalShell";

interface SectionDef {
  key: string;
  label: string;
  adminOnly: boolean;
  Component: ComponentType;
}

// Ordered by concern, admin-only sections grouped first: Connections, then
// Map/feature toggles, then Users; followed by the member-visible sections
// (Teams, content, Data, About).
const SECTIONS: SectionDef[] = [
  { key: "preferences", label: "Preferences", adminOnly: false, Component: PreferencesSection },
  { key: "placesearch", label: "Place search", adminOnly: true, Component: PlaceSearchSection },
  { key: "features", label: "Features & security", adminOnly: true, Component: FeaturesSection },
  { key: "map", label: "Map", adminOnly: true, Component: MapSection },
  { key: "users", label: "Users", adminOnly: true, Component: UsersSection },
  { key: "teams", label: "Teams", adminOnly: false, Component: TeamsSection },
  { key: "categories", label: "Categories", adminOnly: false, Component: CategoriesSection },
  { key: "tags", label: "Tags", adminOnly: true, Component: TagsSection },
  { key: "importexport", label: "Import & export", adminOnly: false, Component: ImportExportSection },
  { key: "backup", label: "Backup & restore", adminOnly: true, Component: BackupSection },
  { key: "apitokens", label: "API access", adminOnly: false, Component: ApiTokensSection },
  { key: "about", label: "About", adminOnly: false, Component: AboutSection },
];

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  // The tab row scrolls sideways in the mobile layout, which a narrow desktop
  // window gets too, and its scrollbar is hidden.
  const navRef = useHorizontalWheel<HTMLElement>();
  const isAdmin = user?.role === "admin";
  const visible = SECTIONS.filter(
    (s) => !s.adminOnly || isAdmin
  );
  const [activeKey, setActiveKey] = useState(visible[0]?.key ?? "data");
  const active = visible.find((s) => s.key === activeKey) ?? visible[0];
  if (!active) return null;
  const Active = active.Component;

  return (
    <ModalShell
      label="Settings"
      onClose={onClose}
      layout="fullscreen"
      desktopWidth={720}
      zIndex={2000}
      cardClassName="poi-scroll"
      cardStyle={{ overflowX: "hidden", overflowY: "hidden", display: "flex", flexDirection: "column" }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: isMobile ? "calc(14px + env(safe-area-inset-top)) 18px 14px" : "22px 24px 16px", borderBottom: `1px solid ${theme.color.line}` }}>
        <h2 style={{ margin: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em" }}>Settings</h2>
        <CloseButton onClick={onClose} size={isMobile ? 38 : 30} />
      </div>
      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", flex: isMobile ? 1 : undefined, minHeight: isMobile ? 0 : 380, maxHeight: isMobile ? undefined : "76vh" }}>
        <nav
          ref={navRef}
          className={isMobile ? "no-scrollbar" : undefined}
          style={
            isMobile
              ? { display: "flex", flexDirection: "row", gap: theme.space.sm, padding: "10px 14px", overflowX: "auto", borderBottom: `1px solid ${theme.color.line}`, flex: "none" }
              : { width: 190, borderRight: `1px solid ${theme.color.line}`, padding: "12px 10px", display: "flex", flexDirection: "column", gap: theme.space.xxs }
          }
        >
          {visible.map((s) => (
            <button key={s.key} type="button" onClick={() => setActiveKey(s.key)} aria-current={s.key === activeKey} style={{ textAlign: "left", whiteSpace: isMobile ? "nowrap" : "normal", flex: "none", padding: isMobile ? "9px 14px" : "9px 12px", borderRadius: theme.radius.input, border: "none", cursor: "pointer", fontFamily: theme.font.ui, fontSize: theme.text.body, fontWeight: s.key === activeKey ? 700 : 600, background: s.key === activeKey ? theme.color.rail : "transparent", color: theme.color.ink }}>
              {s.label}
            </button>
          ))}
        </nav>
        <div className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: isMobile ? "18px 18px calc(18px + env(safe-area-inset-bottom))" : "20px 24px" }}>
          <Active />
        </div>
      </div>
    </ModalShell>
  );
}
