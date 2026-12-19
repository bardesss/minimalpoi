import { useState } from "react";
import type { RouteNodeCreate, RouteNodeKind, RouteNodeRole } from "../../types/api";
import { theme } from "../../theme";
import ModalShell from "../ui/ModalShell";
import SavedPlacePanel from "./placePanels/SavedPlacePanel";
import SearchPlacePanel from "./placePanels/SearchPlacePanel";
import ManualPointPanel from "./placePanels/ManualPointPanel";
import type { PlaceSelection } from "./placePanels/placeSelection";
import Button from "../ui/Button";
import { Input } from "../ui/Input";
import CloseButton from "../ui/CloseButton";


type Method = "saved" | "search" | "manual";

const methodLabel: Record<Method, string> = {
  saved: "Saved place",
  search: "Search a place",
  manual: "Enter coordinates",
};

const chooserBtn = { padding: "12px 14px", border: theme.rule.line, fontWeight: 700 };

export default function AddPlaceModal({
  kind,
  role,
  dayLabel,
  onSubmit,
  onClose,
}: {
  kind: RouteNodeKind;
  role?: RouteNodeRole | null;
  /** The day it lands in, e.g. "THU 16 JUL". */
  dayLabel?: string;
  onSubmit: (body: RouteNodeCreate) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<Method | null>(null);
  const [nights, setNights] = useState(1);

  const title =
    role === "start" ? "Set start place"
    : role === "end" ? "Set end place"
    : `Add ${kind}${dayLabel ? ` to ${dayLabel}` : ""}`;

  function pick(sel: PlaceSelection) {
    onSubmit({ kind, ...(role ? { role } : {}), ...sel, nights: kind === "stay" ? nights : null });
  }

  return (
    <ModalShell label={title} onClose={onClose} layout="sheet" desktopWidth={480} zIndex={2100} cardClassName="poi-scroll">
        <div style={{ position: "sticky", top: 0, background: theme.color.surface0, display: "flex", alignItems: "center", gap: theme.space.md, padding: "18px 20px 14px", zIndex: 2 }}>
          {method !== null && (
            <Button aria-label="Back" onClick={() => setMethod(null)} size="xs">←</Button>
          )}
          <h2 style={{ margin: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em", flex: 1 }}>{title}</h2>
          <CloseButton onClick={onClose} />
        </div>

        <div style={{ padding: "0 20px 20px", display: "grid", gap: 10 }}>
          {kind === "stay" && method !== null && (
            <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.small, color: theme.color.ink }}>
              Nights
              <Input
                aria-label="Nights"
                type="number"
                min={0}
                style={{ width: 80 }}
                value={nights}
                onChange={(e) => setNights(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          )}

          {method === null ? (
            <div style={{ display: "grid", gap: theme.space.md }}>
              {(Object.keys(methodLabel) as Method[]).map((m) => (
                <Button key={m} variant="row" style={chooserBtn} onClick={() => setMethod(m)}>{methodLabel[m]}</Button>
              ))}
            </div>
          ) : method === "saved" ? (
            <SavedPlacePanel onPick={pick} />
          ) : method === "search" ? (
            <SearchPlacePanel onPick={pick} />
          ) : (
            <ManualPointPanel onPick={pick} />
          )}
        </div>
    </ModalShell>
  );
}
