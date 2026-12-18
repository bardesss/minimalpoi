import { useState } from "react";
import type { PlaceSelection } from "./placeSelection";
import { theme } from "../../../theme";
import Button from "../../ui/Button";
import { usePois } from "../../../queries/hooks";
import { Input } from "../../ui/Input";

export default function SavedPlacePanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const poisQuery = usePois();
  const [search, setSearch] = useState("");
  const pois = (poisQuery.data ?? []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <Input aria-label="Search places" placeholder="Search places…" style={{ marginBottom: theme.space.md }} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="poi-scroll ring-inside" style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: theme.space.xs }}>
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
