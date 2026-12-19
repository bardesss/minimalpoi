import { useId, useRef, useState, type ChangeEvent } from "react";
import { useRestoreBackup } from "../../queries/hooks";
import { downloadBackup } from "../../api/backup";
import { triggerDownload } from "../../lib/download";
import { moveFocus, REDRAW_MS } from "../../lib/moveFocus";
import { ApiError } from "../../api/client";
import { plural } from "../../lib/plural";
import { flushDeletes } from "../../lib/pendingDeletes";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { FieldError, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";
import Panel from "../ui/Panel";
import { TOUCH } from "../ui/styles";

const rowLabel = { fontSize: theme.text.body, fontWeight: 700, letterSpacing: "-.01em" } as const;
const rowHint = { margin: `${theme.space.xxs}px 0 0`, fontSize: theme.text.small, color: theme.color.inkSoft } as const;

/** Everything in the instance. Restore replaces all of it, so it stays closed
 * until asked for and looks like what it is. */
export default function BackupSection() {
  const touch = useNeedsTouchTargets();
  const restore = useRestoreBackup();
  const [backingUp, setBackingUp] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [restoreSummary, setRestoreSummary] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const areaId = useId();
  const areaRef = useRef<HTMLDivElement | null>(null);

  function toggleRestore() {
    setRestoring(!restoring);
    if (!restoring) moveFocus(() => [areaRef.current], { leaving: document.activeElement });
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
      <div style={{ borderTop: theme.rule.line, paddingTop: theme.space.xl, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: theme.space.lg }}>
        <Button onClick={toggleRestore} variant="danger" aria-expanded={restoring} aria-controls={restoring ? areaId : undefined}>Restore from a backup</Button>
        {restoring && (
          <Panel id={areaId} ref={areaRef} role="group" aria-label="Restore from a backup" tabIndex={-1} style={{ width: "100%", padding: theme.space.xl, border: `1px solid ${theme.color.delay}` }}>
            <p style={{ ...rowHint, margin: 0 }}>
              Replaces everything from a backup archive, including routes and their attachments and share links.
              Only works on a <strong>fresh instance</strong> (no data and no other users yet).
              All existing API tokens are revoked; create new ones after restoring.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md, marginTop: theme.space.lg, maxWidth: 360 }}>
              {/* The file itself cannot be put back in the input, so its name says it is still chosen. */}
              <input id="restore-file" type="file" accept=".zip,application/zip" aria-label="Choose backup file" onChange={onPickRestoreFile} style={{ fontSize: theme.text.small, maxWidth: "100%", ...(touch && { minHeight: TOUCH }) }} />
              {restoreFile && <div style={{ fontSize: theme.text.small, color: theme.color.inkSoft, overflowWrap: "anywhere" }}>Chosen: {restoreFile.name}</div>}
              <div>
                <FieldLabel htmlFor="restore-confirm">Type RESTORE to confirm</FieldLabel>
                <Input id="restore-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTORE" />
              </div>
              <Button
                onClick={onRestore}
                disabled={!restoreFile || confirmText !== "RESTORE"}
                pending={restore.isPending}
                pendingLabel="Restoring…"
                variant="danger"
              >
                Restore now
              </Button>
            </div>
            {restoreError && <FieldError style={{ marginTop: theme.space.md }}>{restoreError}</FieldError>}
            {restoreSummary && <div role="status" style={{ fontSize: theme.text.small, color: theme.color.ink, marginTop: theme.space.md, fontWeight: 700 }}>{restoreSummary}</div>}
          </Panel>
        )}
      </div>
    </div>
  );
}
