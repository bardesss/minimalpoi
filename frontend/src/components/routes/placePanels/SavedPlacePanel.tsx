import { useState } from "react";
import type { PlaceSelection } from "./placeSelection";
import { inputStyle, theme } from "../../../theme";
import Button from "../../ui/Button";
import { usePois } from "../../../queries/hooks";

export default function SavedPlacePanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const poisQuery = usePois();
  const [search, setSearch] = useState("");
  const pois = (poisQuery.data ?? []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <input aria-label="Search places" placeholder="Search places…" style={{ ...inputStyle, marginBottom: 8 }} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="poi-scroll ring-inside" style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 4 }}>
        {pois.map((p) => (
          <Button key={p.id} variant="row" onClick={() => onPick({ poi_id: p.id })}>
            {p.name}
          </Button>
        ))}
        {pois.length === 0 && <p style={{ margin: 0, fontSize: theme.text.small, color: theme.color.textPlaceholder }}>No matching places.</p>}
      </div>
    </div>
  );
}
