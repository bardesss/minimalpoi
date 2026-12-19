import { useState } from "react";
import type { PlaceSelection } from "./placeSelection";
import { theme } from "../../../theme";
import AsyncList from "../../ui/AsyncList";
import Button from "../../ui/Button";
import { usePois } from "../../../queries/hooks";
import { Input } from "../../ui/Input";

export default function SavedPlacePanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const poisQuery = usePois();
  const [search, setSearch] = useState("");

  return (
    <div>
      <Input aria-label="Search places" placeholder="Search places…" style={{ marginBottom: theme.space.md }} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="poi-scroll ring-inside" style={{ maxHeight: 220, overflowY: "auto", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: theme.space.xs }}>
        <AsyncList query={poisQuery} what="your places" rowHeight={36} empty="No places yet. Search for one, or enter coordinates.">
          {(all) => {
            const pois = all.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));
            return pois.length === 0
              ? <p style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkSoft, overflowWrap: "anywhere" }}>No places match “{search.trim()}”.</p>
              : pois.map((p) => <Button key={p.id} variant="row" onClick={() => onPick({ poi_id: p.id })}>{p.name}</Button>);
          }}
        </AsyncList>
      </div>
    </div>
  );
}
