import { useEffect, useRef, useState } from "react";
import type { RouteNodeCreate, RouteNodeKind, RouteNodeRole } from "../../types/api";
import { moveFocus } from "../../lib/moveFocus";
import { theme } from "../../theme";
import ModalShell from "../ui/ModalShell";
import SavedPlacePanel from "./placePanels/SavedPlacePanel";
import SearchPlacePanel from "./placePanels/SearchPlacePanel";
import ManualPointPanel from "./placePanels/ManualPointPanel";
import type { PlaceSelection } from "./placePanels/placeSelection";
import { ChoiceChip } from "../ui/Chip";
import { Input } from "../ui/Input";
import CloseButton from "../ui/CloseButton";


type Method = "saved" | "search" | "manual";

const methodLabel: Record<Method, string> = {
  saved: "Saved place",
  search: "Search a place",
  manual: "Enter coordinates",
};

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
  const [method, setMethod] = useState<Method>("saved");
  const [nights, setNights] = useState(1);

  // Straight on to typing, where that does not open a keyboard over the page.
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => moveFocus(() => [panelRef.current?.querySelector("input")], { leaving: document.activeElement }), []);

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
          <h2 style={{ margin: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em", flex: 1 }}>{title}</h2>
          <CloseButton onClick={onClose} />
        </div>

        <div style={{ padding: "0 20px 20px", display: "grid", gap: 10 }}>
          <div role="group" aria-label="Where the place comes from" style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md }}>
            {(Object.keys(methodLabel) as Method[]).map((m) => (
              <ChoiceChip key={m} selected={m === method} onClick={() => setMethod(m)}>{methodLabel[m]}</ChoiceChip>
            ))}
          </div>

          {kind === "stay" && (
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

          <div ref={panelRef}>
            {method === "saved" ? <SavedPlacePanel onPick={pick} />
              : method === "search" ? <SearchPlacePanel onPick={pick} />
              : <ManualPointPanel onPick={pick} />}
          </div>
        </div>
    </ModalShell>
  );
}
