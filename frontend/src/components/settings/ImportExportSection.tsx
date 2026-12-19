import { useState, type ChangeEvent } from "react";
import { useImportPois } from "../../queries/hooks";
import { exportPois } from "../../api/portability";
import { triggerDownload } from "../../lib/download";
import { ApiError } from "../../api/client";
import type { ImportResult } from "../../types/api";
import { plural } from "../../lib/plural";
import { flushDeletes } from "../../lib/pendingDeletes";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { buttonStyle, TOUCH } from "../ui/styles";
import { FieldError } from "../ui/Field";

const rowLabel = { fontSize: theme.text.body, fontWeight: 700, letterSpacing: "-.01em" } as const;
// Visually hidden but still focusable (same recipe as ImagePicker), so the
// keyboard can reach the file input; index.css outlines the sibling label.
const hiddenInputStyle = { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" } as const;

const rowHint = { margin: `${theme.space.xxs}px 0 0`, fontSize: theme.text.small, color: theme.color.inkSoft } as const;

export default function ImportExportSection() {
  const touch = useNeedsTouchTargets();
  const importPois = useImportPois();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    setResult(null);
    try {
      // These read the places on the server, where a pending delete still counts.
      await flushDeletes();
      setResult(await importPois.mutateAsync(file));
    } catch (err) {
      setImportError(err instanceof ApiError ? err.message : "Couldn't read this file. Use a .csv, .json, or .geojson export.");
    }
  }

  async function onExport() {
    setExporting(true);
    setExportError(null);
    try {
      await flushDeletes();
      triggerDownload(await exportPois(), "minimalpoi-places.geojson");
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : "Export failed. Try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xl }}>
      <div>
        <div style={rowLabel}>Import places</div>
        <p style={rowHint}>Upload a GeoJSON or CSV file. Likely duplicates are skipped.</p>
        <input id="data-import-file" type="file" accept=".json,.geojson,.csv" onChange={onFile} style={hiddenInputStyle} className="photo-file-input" />
        <label htmlFor="data-import-file" className="hover-btn" style={{ ...buttonStyle(), ...(touch && { minHeight: TOUCH }), display: "inline-flex", alignItems: "center", marginTop: theme.space.md }}>
          {importPois.isPending ? "Importing…" : "Choose file"}
        </label>
        {importError && <FieldError style={{ marginTop: theme.space.md }}>{importError}</FieldError>}
        {result && (
          <div role="status" style={{ fontSize: theme.text.small, color: theme.color.ink, marginTop: theme.space.md }}>
            <div style={{ fontWeight: 700 }}>{result.created} added · {result.skipped} skipped (duplicates)</div>
            {(result.images_skipped ?? 0) > 0 && (
              <div style={{ marginTop: theme.space.xs, color: theme.color.inkSoft }}>
                {plural(result.images_skipped ?? 0, "place")} imported without an image (remote image limit per import reached).
              </div>
            )}
            {result.errors.length > 0 && (
              <ul style={{ margin: `${theme.space.md}px 0 0`, paddingLeft: 18, color: theme.color.inkSoft }}>
                {result.errors.map((er) => <li key={er.row}>row {er.row}: {er.reason}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
      <div style={{ borderTop: `1px solid ${theme.color.line}`, paddingTop: 14 }}>
        <div style={rowLabel}>Export places</div>
        <p style={rowHint}>Download all your places as a GeoJSON backup.</p>
        <Button onClick={onExport} pending={exporting} pendingLabel="Exporting…" variant="primary" style={{ marginTop: 10 }}>
          Export GeoJSON
        </Button>
        {exportError && <FieldError style={{ marginTop: theme.space.md }}>{exportError}</FieldError>}
      </div>
    </div>
  );
}
