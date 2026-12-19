import { useEffect, useRef, useState } from "react";
import { type CountryCode, getCountries, getCountryCallingCode } from "libphonenumber-js";
import Flag from "./Flag";
import { useNeedsTouchTargets } from "../lib/useNeedsTouchTargets";
import { theme } from "../theme";
import { Input } from "./ui/Input";
import { controlStyle, TOUCH } from "./ui/styles";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

// All ~245 regions libphonenumber knows about, with a localized display name.
export const COUNTRIES = getCountries()
  .map((code) => ({ code, calling: getCountryCallingCode(code), name: regionNames.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name));

/**
 * Compact country picker: the trigger shows just the flag + dial code (a full
 * country name is too wide), and the dropdown is a searchable, flag-prefixed
 * list. A native <select> can't render the flag SVG in its collapsed state, so
 * this is a small custom listbox instead.
 */
export default function CountrySelect({
  value,
  onChange,
}: {
  value: CountryCode;
  onChange: (code: CountryCode) => void;
}) {
  const touch = useNeedsTouchTargets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const current = COUNTRIES.find((c) => c.code === value);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const digits = q.replace(/^\+/, "");
  const filtered = q
    ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.calling.includes(digits))
    : COUNTRIES;

  function select(code: CountryCode) {
    onChange(code);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={ref} style={{ position: "relative" }} data-dialog-escape={open ? "ignore" : undefined}>
      <button
        type="button"
        aria-label={`Country: ${current?.name ?? value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          ...controlStyle(),
          minHeight: touch ? TOUCH : undefined,
          width: "auto",
          display: "flex",
          alignItems: "center",
          gap: theme.space.sm,
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        <Flag code={value} />
        <span>+{current?.calling}</span>
        <span aria-hidden style={{ marginLeft: theme.space.xxs, color: theme.color.inkMuted }}>▾</span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Country"
          style={{
            position: "absolute",
            zIndex: 40,
            top: "calc(100% + 4px)",
            left: 0,
            width: 280,
            maxWidth: "calc(100vw - 32px)",  // never overflow a narrow phone screen
            maxHeight: "min(50vh, 320px)",
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            background: theme.color.surface0,
            border: `1px solid ${theme.color.edge}`,
            borderRadius: theme.radius.card,
            padding: theme.space.sm,
          }}
        >
          <Input
            autoFocus
            aria-label="Search country"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: theme.space.sm }}
          />
          {filtered.map((c) => {
            const selected = c.code === value;
            return (
              <button
                key={c.code}
                type="button"
                role="option"
                aria-selected={selected}
                aria-label={`${c.name} (+${c.calling})`}
                onClick={() => select(c.code)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: theme.space.md,
                  width: "100%",
                  minHeight: touch ? TOUCH : undefined,
                  padding: "10px 8px",
                  border: "none",
                  borderRadius: theme.radius.tag,
                  cursor: "pointer",
                  background: selected ? theme.color.rail : "transparent",
                  color: theme.color.ink,
                  fontFamily: theme.font.ui,
                  fontSize: theme.text.body,
                  textAlign: "left",
                }}
              >
                <Flag code={c.code} />
                <span style={{ flex: 1 }}>{c.name}</span>
                <span style={{ color: theme.color.inkSoft }}>+{c.calling}</span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div style={{ padding: theme.space.md, fontSize: theme.text.small, color: theme.color.inkSoft }}>No match</div>
          )}
        </div>
      )}
    </div>
  );
}
