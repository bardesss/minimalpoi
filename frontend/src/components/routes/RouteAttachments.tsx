import { useRef } from "react";
import type { RouteAttachment } from "../../types/api";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import { attachmentUrl } from "../../api/routes";
import { useUploadRouteAttachment } from "../../queries/hooks";
import { useDeleteWithUndo } from "../../queries/useDeletes";
import Button from "../ui/Button";
import { TOUCH } from "../ui/styles";

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp";

function prettySize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Tickets/confirmations for a single stop or stay. PDF + image uploads; the
// backend enforces the magic-byte allowlist and size cap.
export default function RouteAttachments({
  routeId,
  nodeId,
  attachments,
  canEdit,
}: {
  routeId: number;
  nodeId: number;
  attachments: RouteAttachment[];
  canEdit: boolean;
}) {
  const touch = useNeedsTouchTargets();
  const upload = useUploadRouteAttachment(routeId);
  const remove = useDeleteWithUndo();
  const inputRef = useRef<HTMLInputElement | null>(null);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) upload.mutate({ file, nodeId });
    e.target.value = ""; // allow re-picking the same file
  }

  return (
    <div style={{ marginTop: theme.space.md }}>
      {attachments.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: theme.space.xs }}>
          {attachments.map((a) => (
            <li key={a.id} data-focus-id={`attachment:${a.id}`} style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.small }}>
              <a
                href={attachmentUrl(routeId, a.id)}
                target="_blank"
                rel="noreferrer"
                style={{ color: theme.color.ink, textDecoration: "underline", fontWeight: 600, ...(touch && { minHeight: TOUCH, lineHeight: `${TOUCH}px` }), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                📎 {a.filename}
              </a>
              <span style={{ color: theme.color.inkMuted }}>{prettySize(a.size)}</span>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Delete ${a.filename}`}
                  onClick={() => remove({ kind: "attachment", id: a.id, name: a.filename, routeId })}
                  style={{ marginLeft: "auto", ...(touch && { flex: "none", minWidth: TOUCH, minHeight: TOUCH }), border: "none", background: "none", color: theme.color.delay, cursor: "pointer", fontSize: theme.text.body, lineHeight: 1 }}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <>
          <Button
            onClick={() => inputRef.current?.click()}
            pending={upload.isPending}
            style={{ border: "none", background: "none", padding: 0, marginTop: attachments.length ? theme.space.sm : 0, fontSize: theme.text.small }}
          >
            + Add file
          </Button>
          <input ref={inputRef} type="file" accept={ACCEPT} aria-label="Add file" onChange={onFile} style={{ display: "none" }} />
        </>
      )}
    </div>
  );
}
