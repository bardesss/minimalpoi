import { useRef, useState } from "react";
import type { PlaceSearchResult, PoiDraft } from "../../types/api";
import { ApiError } from "../../api/client";
import { moveFocus } from "../../lib/moveFocus";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { FieldError, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";


// The provider-neutral place search sub-flow (Google Places or OpenStreetMap).
// Owns the query text, in-flight flag, error and result list, so searching and
// browsing results doesn't re-render the main form. Picking a result hands the
// resolved draft up via onApplyDraft.
export function PlaceSearchSection({
  onSearchPlaces,
  onPickPlace,
  onApplyDraft,
}: {
  onSearchPlaces: (query: string) => Promise<PlaceSearchResult[]>;
  onPickPlace?: (placeId: string) => Promise<PoiDraft>;
  onApplyDraft: (draft: PoiDraft, source: string) => void;
}) {
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceSearchResult[]>([]);

  const searchRef = useRef<HTMLButtonElement | null>(null);

  async function runSearch() {
    if (searchText.trim() === "") return;
    setSearching(true);
    setSearchError(null);
    setResults([]);
    try {
      const found = await onSearchPlaces(searchText.trim());
      setResults(found);
      if (found.length === 0) setSearchError("No matching places found.");
    } catch (err) {
      setSearchError(
        err instanceof ApiError && err.status === 400 ? err.message : "Search failed. Try again, or fill the form manually.",
      );
    } finally {
      setSearching(false);
    }
  }

  async function pickPlace(result: PlaceSearchResult) {
    if (!onPickPlace) return;
    setSearchError(null);
    setResults([]);
    setSearchText("");
    moveFocus(() => [document.getElementById("poi-place-search"), searchRef.current]);
    try {
      const draft = await onPickPlace(result.place_id);
      onApplyDraft(draft, result.source === "osm" ? "OpenStreetMap" : "Google Places");
    } catch {
      setSearchError("Couldn't load that place. Try another or fill the form manually.");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
      <FieldLabel htmlFor="poi-place-search">Search places</FieldLabel>
      <div style={{ display: "flex", gap: theme.space.md }}>
        {/* Rendered inside the parent <form>, so Enter must be swallowed here
            or it would submit the form instead of running the search. */}
        <Input
          id="poi-place-search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runSearch(); } }}
          placeholder="Search places by name"
          enterKeyHint="search"
        />
        <Button ref={searchRef} onClick={runSearch} pending={searching} pendingLabel="Searching…" style={{ flex: "none", whiteSpace: "nowrap" }}>Search</Button>
      </div>
      {searchError && <FieldError role="status">{searchError}</FieldError>}
      {results.length > 0 && (
        <ul className="ring-inside" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: theme.space.xs, maxHeight: 200, overflowY: "auto", border: `1px solid ${theme.color.line}`, borderRadius: theme.radius.input }}>
          {results.map((r) => (
            <li key={r.place_id}>
              <button
                type="button"
                onClick={() => pickPlace(r)}
                style={{ width: "100%", textAlign: "left", padding: "8px 10px", background: "transparent", border: "none", cursor: "pointer", display: "flex", flexDirection: "column", gap: theme.space.xxs }}
              >
                <span style={{ fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink }}>{r.name}</span>
                {r.address && <span style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>{r.address}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {results.some((r) => r.source === "osm") && (
        <div style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>Results from OpenStreetMap</div>
      )}
    </div>
  );
}
