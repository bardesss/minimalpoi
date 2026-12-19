import { useRef, useState } from "react";
import type { PlaceSearchResult, PoiCreate, PoiDraft } from "../../../types/api";
import type { PlaceSelection } from "./placeSelection";
import { ApiError } from "../../../api/client";
import { moveFocus, REDRAW_MS } from "../../../lib/moveFocus";
import { theme } from "../../../theme";
import { useCreatePoi, usePlaceDraft, useSearchPlaces } from "../../../queries/hooks";
import Button from "../../ui/Button";
import { FieldError } from "../../ui/Field";
import { Input } from "../../ui/Input";

function toPoiCreate(draft: PoiDraft): PoiCreate {
  return {
    name: draft.name ?? "",
    lat: draft.lat as number,
    lng: draft.lng as number,
    address: draft.address,
    city: draft.city,
    country_code: draft.country_code,
    category_id: null,
    tags: [],
    notes: draft.description,
    phone: draft.phone,
    website: draft.website,
    image_url: draft.image_url,
    source_url: draft.source_url,
  };
}

export default function SearchPlacePanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const searchPlaces = useSearchPlaces();
  const placeDraft = usePlaceDraft();
  const createPoi = useCreatePoi();

  const [gQuery, setGQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [selected, setSelected] = useState<PoiDraft | null>(null);
  const [alsoSave, setAlsoSave] = useState(false);
  const [gError, setGError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef<HTMLButtonElement | null>(null);
  const addRef = useRef<HTMLButtonElement | null>(null);

  async function runSearch() {
    if (gQuery.trim() === "") return;
    setBusy(true);
    setGError(null);
    setResults([]);
    setSelected(null);
    try {
      const found = await searchPlaces.mutateAsync(gQuery.trim());
      setResults(found);
      if (found.length === 0) setGError("No matching places found.");
    } catch (err) {
      setGError(
        err instanceof ApiError && err.status === 400 ? err.message : "Search failed. Try again, or fill the form manually.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function selectResult(r: PlaceSearchResult) {
    const pressed = document.activeElement;
    setBusy(true);
    setGError(null);
    try {
      const draft = await placeDraft.mutateAsync(r.place_id);
      setSelected(draft);
      setResults([]);
      moveFocus(() => [addRef.current], { leaving: pressed, waitMs: REDRAW_MS });
    } catch {
      setGError("Couldn't load that place. Try another.");
    } finally {
      setBusy(false);
    }
  }

  function backToResults() {
    setSelected(null);
    setAlsoSave(false);
    setGError(null);
    moveFocus(() => [inputRef.current, searchRef.current]);
  }

  async function addSelected() {
    if (!selected) return;
    if (selected.lat == null || selected.lng == null) {
      setGError("This place has no coordinates. Pick another.");
      return;
    }
    setBusy(true);
    setGError(null);
    try {
      if (alsoSave) {
        const poi = await createPoi.mutateAsync(toPoiCreate(selected));
        onPick({ poi_id: poi.id });
      } else {
        onPick({ name: selected.name ?? "", lat: selected.lat, lng: selected.lng });
      }
    } catch {
      setGError("Couldn't add that place. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: theme.space.md }}>
      {selected ? (
        <div style={{ display: "grid", gap: theme.space.md }}>
          <div style={{ fontFamily: theme.font.ui, fontSize: theme.text.body, color: theme.color.ink }}>
            <strong>{selected.name}</strong>
            {selected.address && <div style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>{selected.address}</div>}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.small, color: theme.color.ink }}>
            <input type="checkbox" checked={alsoSave} onChange={(e) => setAlsoSave(e.target.checked)} />
            Also save to my places
          </label>
          <div style={{ display: "flex", gap: theme.space.md }}>
            <Button ref={addRef} variant="primary" onClick={addSelected} pending={busy}>Add place</Button>
            <Button onClick={backToResults}>Back to results</Button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: theme.space.md }}>
            <Input
              ref={inputRef}
              aria-label="Search places"
              placeholder="Search places…"
              value={gQuery}
              onChange={(e) => setGQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runSearch(); } }}
              enterKeyHint="search"
            />
            <Button ref={searchRef} style={{ whiteSpace: "nowrap" }} onClick={runSearch} pending={busy} pendingLabel="Searching…">Search</Button>
          </div>
          {results.length > 0 && (
            <div className="poi-scroll ring-inside" style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: theme.space.xs }}>
              {results.map((r) => (
                <Button key={r.place_id} variant="row" onClick={() => selectResult(r)}>
                  <div style={{ fontFamily: theme.font.ui, fontSize: theme.text.body, color: theme.color.ink }}>{r.name}</div>
                  {r.address && <div style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>{r.address}</div>}
                </Button>
              ))}
            </div>
          )}
          {results.some((r) => r.source === "osm") && (
            <div style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>Results from OpenStreetMap</div>
          )}
        </>
      )}
      {gError && <FieldError role="status">{gError}</FieldError>}
    </div>
  );
}
