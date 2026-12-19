import { useState } from "react";
import type { PoiDraft } from "../../types/api";
import { plural } from "../../lib/plural";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { FieldError, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";


// The "enrich from URL" sub-flow. Owns the URL text, in-flight flag and its own
// error, so typing or retrying here doesn't re-render the main form. The
// resulting draft is handed up via onApplyDraft, because it writes the shared
// name/address/coords/image fields and the provenance banner.
export function EnrichSection({
  onEnrich,
  onApplyDraft,
  filledCount,
  enrichHost,
}: {
  onEnrich: (url: string) => Promise<PoiDraft>;
  onApplyDraft: (draft: PoiDraft, sourceHost: string | null) => void;
  filledCount: number;
  enrichHost: string | null;
}) {
  const [enrichUrlText, setEnrichUrlText] = useState("");
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);

  async function runEnrich() {
    if (enrichUrlText.trim() === "") return;
    setEnriching(true);
    setEnrichError(null);
    try {
      const draft = await onEnrich(enrichUrlText.trim());
      let host: string | null = null;
      try {
        host = new URL(enrichUrlText.trim()).host;
      } catch {
        host = null;
      }
      onApplyDraft(draft, host);
    } catch {
      setEnrichError("Couldn't read that link. Fill the form manually.");
    } finally {
      setEnriching(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
      <FieldLabel htmlFor="poi-enrich-url">Enrich from URL</FieldLabel>
      <div style={{ display: "flex", gap: theme.space.md }}>
        {/* Rendered inside the parent <form>, so Enter must be swallowed here
            or it would submit the form instead of running enrichment. */}
        <Input
          id="poi-enrich-url"
          type="url"
          inputMode="url"
          value={enrichUrlText}
          onChange={(e) => setEnrichUrlText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runEnrich(); } }}
          placeholder="Paste a Google Maps or website link"
        />
        <Button onClick={runEnrich} pending={enriching} pendingLabel="Enriching…" style={{ flex: "none", whiteSpace: "nowrap" }}>Enrich</Button>
      </div>
      {enrichError && <FieldError role="status">{enrichError}</FieldError>}
      {filledCount > 0 && enrichHost && (
        <div role="status" style={{ fontSize: theme.text.small, color: theme.color.ink, background: theme.color.rail, border: `1px solid ${theme.color.line}`, borderRadius: theme.radius.input, padding: "8px 10px" }}>
          Filled {plural(filledCount, "field")} from {enrichHost}. Review before saving.
        </div>
      )}
    </div>
  );
}
