import { useState, type ChangeEvent } from "react";
import { useImportPois, useRestoreBackup } from "../../queries/hooks";
import { exportPois } from "../../api/portability";
import { downloadBackup } from "../../api/backup";
import { triggerDownload } from "../../lib/download";
import { moveFocus, REDRAW_MS } from "../../lib/moveFocus";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import type { ImportResult } from "../../types/api";
import { plural } from "../../lib/plural";
import { flushDeletes } from "../../lib/pendingDeletes";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { buttonStyle } from "../ui/styles";
import { FieldError } from "../ui/Field";
import { Input } from "../ui/Input";

const rowLabel = { fontSize: theme.text.body, fontWeight: 700, letterSpacing: "-.01em" } as const;
// Visually hidden but still focusable (same recipe as ImagePicker), so the
// keyboard can reach the file input; index.css outlines the sibling label.
const hiddenInputStyle = { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" } as const;

const rowHint = { margin: `${theme.space.xxs}px 0 0`, fontSize: theme.text.small, color: theme.color.inkSoft } as const;

export default function DataSection() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const importPois = useImportPois();
  const restore = useRestoreBackup();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [restoreSummary, setRestoreSummary] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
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

  async function onDownloadBackup() {
    setBackingUp(true);
    setBackupError(null);
    try {
      await flushDeletes();
      triggerDownload(await downloadBackup(), "minimalpoi-backup.zip");
    } catch (err) {
      setBackupError(err instanceof ApiError ? err.message : "Backup failed. Try again.");
    } finally {
      setBackingUp(false);
    }
  }

  function onPickRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    setRestoreSummary(null);
    setRestoreError(null);
    setRestoreFile(e.target.files?.[0] ?? null);
  }

  async function onRestore() {
    if (!restoreFile) return;
    const pressed = document.activeElement;
    setRestoreSummary(null);
    setRestoreError(null);
    try {
      await flushDeletes();
      const res = await restore.mutateAsync(restoreFile);
      const total = Object.values(res.restored).reduce((a, b) => a + b, 0);
      setRestoreSummary(`Restored ${plural(total, "record")}. Reload and sign in with the restored credentials.`);
      setRestoreFile(null);
      setConfirmText("");
      // The form is empty again, which disables the button that was pressed.
      moveFocus(() => [document.getElementById("restore-file")], { leaving: pressed, waitMs: REDRAW_MS });
    } catch (err) {
      setRestoreError(err instanceof ApiError ? err.message : "Restore failed. Check that the file is a MinimalPOI backup.");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xl }}>
      <div>
        <div style={rowLabel}>Import places</div>
        <p style={rowHint}>Upload a GeoJSON or CSV file. Likely duplicates are skipped.</p>
        <input id="data-import-file" type="file" accept=".json,.geojson,.csv" onChange={onFile} style={hiddenInputStyle} className="photo-file-input" />
        <label htmlFor="data-import-file" className="hover-btn" style={{ ...buttonStyle(), display: "inline-block", marginTop: theme.space.md }}>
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

      {isAdmin && (
        <div style={{ borderTop: `1px solid ${theme.color.line}`, paddingTop: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={rowLabel}>Full backup</div>
            <p style={rowHint}>
              Download a complete archive of <em>all</em> data: places, photos, users, teams, comments, ratings and settings.
              The file contains secrets (password hashes, saved API keys); keep it private.
            </p>
            <Button onClick={onDownloadBackup} pending={backingUp} pendingLabel="Preparing…" variant="primary" style={{ marginTop: 10 }}>
              Download backup
            </Button>
            {backupError && <FieldError style={{ marginTop: theme.space.md }}>{backupError}</FieldError>}
          </div>
          <div>
            <div style={rowLabel}>Restore from backup</div>
            <p style={rowHint}>
              Replaces everything from a backup archive, including routes and their attachments and share links.
              Only works on a <strong>fresh instance</strong> (no data and no other users yet).
              All existing API tokens are revoked; create new ones after restoring.
              Type <code>RESTORE</code> to confirm.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md, marginTop: theme.space.md, maxWidth: 360 }}>
              <input id="restore-file" type="file" accept=".zip,application/zip" aria-label="Choose backup file" onChange={onPickRestoreFile} style={{ fontSize: theme.text.small }} />
              <label htmlFor="restore-confirm" style={{ fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink }}>Type RESTORE to confirm</label>
              <Input id="restore-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTORE" />
              <Button
                onClick={onRestore}
                disabled={!restoreFile || confirmText !== "RESTORE"}
                pending={restore.isPending}
                pendingLabel="Restoring…"
                variant="primary"
              >
                Restore now
              </Button>
            </div>
            {restoreError && <FieldError style={{ marginTop: theme.space.md }}>{restoreError}</FieldError>}
            {restoreSummary && <div role="status" style={{ fontSize: theme.text.small, color: theme.color.ink, marginTop: theme.space.md, fontWeight: 700 }}>{restoreSummary}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
