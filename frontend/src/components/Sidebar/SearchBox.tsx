import { useRef, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { TOUCH } from "../ui/styles";

/** `compact` is the phone layout: tighter. */
export default function SearchBox({ value, onChange, trailing, compact = false }: { value: string; onChange: (v: string) => void; trailing?: ReactNode; compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const touch = useNeedsTouchTargets();
  const clearSize = touch ? TOUCH : 30;
  return (
    <div style={{ padding: compact ? "8px 20px 4px" : "14px 20px 4px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: theme.space.md }}>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <Search size={14} color={theme.color.inkMuted} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} aria-hidden />
          <input
            ref={inputRef}
            id="poi-search"
            aria-label="Search places, cities, countries or tags"
            placeholder="Search places, cities, countries or tags"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ width: "100%", minHeight: touch ? TOUCH : undefined, padding: `10px ${clearSize + 2}px 10px 32px`, borderRadius: theme.radius.input, border: `1px solid ${theme.color.edge}`, background: theme.color.page, fontFamily: theme.font.ui, fontSize: theme.text.body, color: theme.color.ink, boxSizing: "border-box" }}
          />
          {value !== "" ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => { onChange(""); inputRef.current?.focus(); }}
              style={{ position: "absolute", right: 1, top: "50%", transform: "translateY(-50%)", width: clearSize, height: clearSize, padding: 0, border: "none", background: "none", color: theme.color.inkSoft, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <X size={compact ? 18 : 15} aria-hidden />
            </button>
          ) : !compact && (
            // The shortcut that puts you in this field, see useSearchHotkey.
            <kbd aria-hidden style={{ position: "absolute", right: 9, top: "50%", transform: "translateY(-50%)", padding: `0 ${theme.space.sm}px`, border: theme.rule.line, background: theme.color.surface0, fontFamily: theme.font.ui, fontSize: theme.text.small, color: theme.color.inkMuted, pointerEvents: "none" }}>/</kbd>
          )}
        </div>
        {trailing}
      </div>
    </div>
  );
}
