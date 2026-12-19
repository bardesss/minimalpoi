import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { theme } from "../theme";
import { byFocusId, moveFocus } from "../lib/moveFocus";
import { UnsavedInputContext, useUnsavedForms } from "../lib/unsavedInput";
import { readSettingsSection, writeSettingsSection } from "../lib/settingsSectionPref";
import { useIsMobile } from "../lib/useMediaQuery";
import { groupsFor, type SectionKey } from "./settings/sections";
import SettingsNav from "./settings/SettingsNav";
import Button from "./ui/Button";
import CloseButton from "./ui/CloseButton";
import ModalShell from "./ui/ModalShell";
import { useDiscardQuestion } from "./ui/useDiscardQuestion";

/**
 * The names of the sections beside the open one. A phone shows one of the two:
 * the list first, then a section with a way back.
 *
 * Both widths render the same elements, and a section that was open stays
 * mounted, so nothing typed is lost by looking at another one or by turning a
 * phone. Only closing the dialog drops it, and that asks first.
 */
export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const groups = groupsFor(user?.role === "admin");
  const sections = groups.flatMap((g) => g.sections);

  const [chosen, setChosen] = useState<string | null>(readSettingsSection);
  const active = sections.find((s) => s.key === chosen) ?? sections[0];
  // Whether a section is open. Always so on desktop, where it is in view.
  const [opened, setOpened] = useState(!isMobile);
  useEffect(() => { if (!isMobile) setOpened(true); }, [isMobile]);
  const showing = opened || !isMobile;
  const [visited, setVisited] = useState<SectionKey[]>([]);

  const activeKey = active.key;
  useEffect(() => {
    if (showing) setVisited((now) => (now.includes(activeKey) ? now : [...now, activeKey]));
  }, [showing, activeKey]);

  function open(key: SectionKey) {
    setChosen(key);
    setOpened(true);
    writeSettingsSection(key);
    // Desktop keeps it on the name that was pressed.
    if (isMobile) moveFocus(() => byFocusId("settings-back"), { leaving: document.activeElement });
  }
  function backToList() {
    setOpened(false);
    moveFocus(() => byFocusId(`settings:${active.key}`), { leaving: document.activeElement });
  }

  const inSection = isMobile && opened;

  const { unsaved, about, report } = useUnsavedForms();
  const { requestClose, question } = useDiscardQuestion({
    dirty: unsaved,
    about,
    onClose,
    // A click outside leaves the focus nowhere to go back to.
    returnTo: () => document.querySelector<HTMLElement>(`[data-focus-id="${inSection ? "settings-back" : `settings:${activeKey}`}"]`),
  });

  // Turning a phone takes Back away, or the names. What had the focus there
  // gives it to the other.
  const navRef = useRef<HTMLElement | null>(null);
  const wasMobile = useRef(isMobile);
  useEffect(() => {
    if (wasMobile.current === isMobile) return;
    wasMobile.current = isMobile;
    moveFocus(() => byFocusId(inSection ? "settings-back" : `settings:${activeKey}`), { leaving: inSection ? navRef.current : null });
  }, [isMobile, inSection, activeKey]);

  const title = inSection ? active.label : "Settings";

  return (
    <ModalShell
      label="Settings"
      // Escape and the phone's own Back leave the section first, unless the
      // question is open: they go to that.
      onClose={inSection && !question ? backToList : requestClose}
      layout="fullscreen"
      desktopWidth={760}
      zIndex={2000}
      cardStyle={{ overflow: "hidden", display: "flex", flexDirection: "column" }}
    >
      <div style={{ flex: "none", display: "flex", alignItems: "center", gap: theme.space.md, padding: isMobile ? `calc(${theme.space.md}px + env(safe-area-inset-top)) 18px ${theme.space.md}px` : "22px 24px 16px", borderBottom: theme.rule.line }}>
        {inSection && <Button data-focus-id="settings-back" aria-label="Back to settings" onClick={backToList} style={{ flex: "none", width: 44, height: 44, padding: 0 }}>←</Button>}
        <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em" }}>{title}</h2>
        <CloseButton onClick={requestClose} />
      </div>
      <div style={{ display: "flex", flex: isMobile ? 1 : undefined, minHeight: isMobile || question ? 0 : "min(380px, 60vh)", maxHeight: isMobile ? undefined : "76vh" }}>
        <SettingsNav navRef={navRef} groups={groups} current={showing ? active.key : null} onSelect={open} list={isMobile} away={inSection} />
        {sections.filter((s) => (showing && s.key === active.key) || visited.includes(s.key)).map(({ key, Component }) => {
          const away = !showing || key !== active.key;
          return (
            <div
              key={key}
              inert={away || undefined}
              className="poi-scroll"
              style={{ display: away ? "none" : "block", flex: 1, minWidth: 0, minHeight: 0, overflowY: "auto", padding: isMobile ? "18px 18px calc(18px + env(safe-area-inset-bottom))" : "20px 24px" }}
            >
              <UnsavedInputContext value={report}><Component /></UnsavedInputContext>
            </div>
          );
        })}
      </div>
      {question && (
        <div style={{ flex: "none", borderTop: theme.rule.line, padding: isMobile ? `${theme.space.lg}px 18px calc(${theme.space.lg}px + env(safe-area-inset-bottom))` : "14px 24px 18px" }}>
          {question}
        </div>
      )}
    </ModalShell>
  );
}
