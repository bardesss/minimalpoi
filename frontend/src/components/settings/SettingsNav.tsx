import { useId, type Ref } from "react";
import { ChevronRight } from "lucide-react";
import { theme } from "../../theme";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { TOUCH } from "../ui/styles";
import SectionLabel from "../ui/SectionLabel";
import type { SectionDef, SectionGroup, SectionKey } from "./sections";

/** The sections by group: a column beside the open one, or with `list` the
 * whole screen of a phone. */
export default function SettingsNav({ groups, current, onSelect, list, away, navRef }: {
  groups: SectionGroup[];
  /** Null while no section is open. */
  current: SectionKey | null;
  onSelect: (key: SectionKey) => void;
  list: boolean;
  /** Kept in the page, but out of sight and out of reach. */
  away: boolean;
  navRef?: Ref<HTMLElement>;
}) {
  const id = useId();
  const touch = useNeedsTouchTargets();
  const entry = (s: SectionDef) => (
    <button
      key={s.key}
      type="button"
      data-focus-id={`settings:${s.key}`}
      onClick={() => onSelect(s.key)}
      aria-current={s.key === current ? "true" : undefined}
      className="hover-row"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: theme.space.md,
        width: "100%",
        flex: "none",
        minHeight: list ? 48 : touch ? TOUCH : undefined,
        padding: list ? `${theme.space.md}px 18px` : `7px ${theme.space.lg}px`,
        border: "none",
        borderBottom: list ? theme.rule.line : "none",
        background: s.key === current ? theme.color.rail : "transparent",
        color: theme.color.ink,
        fontFamily: theme.font.ui,
        fontSize: list ? theme.text.lead : theme.text.body,
        fontWeight: s.key === current ? 700 : 600,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      {s.label}
      {list && <ChevronRight size={18} color={theme.color.inkMuted} aria-hidden />}
    </button>
  );

  return (
    <nav
      ref={navRef}
      aria-label="Settings sections"
      inert={away || undefined}
      className="poi-scroll ring-inside"
      style={{
        display: away ? "none" : "flex",
        flexDirection: "column",
        minHeight: 0,
        overflowY: "auto",
        ...(list
          ? { flex: 1, paddingBottom: "env(safe-area-inset-bottom)" }
          : { flex: "none", width: 200, padding: "12px 10px", borderRight: theme.rule.line }),
      }}
    >
      {groups.map((g, i) => {
        const labelId = `${id}-${i}`;
        return (
          <div key={g.label ?? "other"} role={g.label ? "group" : undefined} aria-labelledby={g.label ? labelId : undefined} style={{ flex: "none", marginTop: i === 0 && !list ? 0 : theme.space.xl }}>
            {g.label && <SectionLabel id={labelId} style={{ margin: 0, padding: list ? `${theme.space.xs}px 18px` : `${theme.space.xs}px ${theme.space.lg}px` }}>{g.label}</SectionLabel>}
            {g.sections.map(entry)}
          </div>
        );
      })}
    </nav>
  );
}
