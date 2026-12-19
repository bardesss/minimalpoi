import { useRef, useState } from "react";
import { useDeleteTag, useRenameTag, useTags } from "../../queries/hooks";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import { plural } from "../../lib/plural";
import { figureStyle, theme } from "../../theme";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { FieldError } from "../ui/Field";
import InlineForm from "../ui/InlineForm";
import { Input } from "../ui/Input";
import Panel from "../ui/Panel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";
import { rowName } from "./rowName";
import { sectionTab } from "./sectionTab";

export default function TagsSection() {
  const tagsQuery = useTags();
  const renameTag = useRenameTag();
  const deleteTag = useDeleteTag();
  const { notify } = useToast();
  const { errors, show, clear } = useFieldErrors({ name: "tag-name" });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  // Not for a tag that is gone: the form, and so the question, is gone too.
  const unsaved = value !== editing && (tagsQuery.data ?? []).some((t) => t.tag === editing);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const { discardFirst, question } = useDiscardQuestion({ dirty: unsaved, returnTo: () => cancelRef.current });

  // The tag whose Rename gets the focus after the form: after a rename, the new name.
  const renamedRef = useRef("");
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const renameButton = () => [...(sectionRef.current?.querySelectorAll("[data-rename]") ?? [])].find((b) => b.getAttribute("data-rename") === renamedRef.current);

  function startRename(tag: string) { renamedRef.current = tag; setConfirming(null); clear("name"); setEditing(tag); setValue(tag); }
  async function save() {
    if (editing == null || show({ name: value.trim() === "" ? "Give the tag a name" : null })) return;
    try {
      await renameTag.mutateAsync({ oldTag: editing, newTag: value.trim() });
      renamedRef.current = value.trim();
      setEditing(null);
      notify("Tag renamed");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Rename failed", "error");
    }
  }

  function remove(tag: string) {
    deleteTag.mutate(tag, {
      onSuccess: () => { setConfirming(null); notify("Tag deleted"); },
      onError: (e) => notify(e instanceof Error ? e.message : "Delete failed", "error"),
    });
  }

  return (
    <AsyncList query={tagsQuery} what="the tags" rowHeight={48} empty="No tags yet. Tags you add to places show up here.">{(tags) => (
    <div ref={sectionRef} style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
      {tags.map((t) => (
        <Panel key={t.tag} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
          {editing === t.tag ? (
            <InlineForm label={`Rename ${t.tag}`} returnTo={() => [renameButton(), sectionTab()]} unsaved={unsaved} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Input id="tag-name" aria-label={`New name for ${t.tag}`} invalid={errors.name != null} aria-describedby={errors.name ? "tag-name-error" : undefined} style={{ flex: 1 }} value={value} onChange={(e) => { setValue(e.target.value); clear("name"); }} />
              {!question && (
                <>
                  <Button onClick={save} pending={renameTag.isPending} pendingLabel="Saving…" variant="primary" size="sm">Save</Button>
                  <Button ref={cancelRef} onClick={() => setEditing(null)} size="sm">Cancel</Button>
                </>
              )}
              {errors.name && <FieldError id="tag-name-error" style={{ flex: "1 1 100%" }}>{errors.name}</FieldError>}
              {question && <div style={{ flex: "1 1 100%" }}>{question}</div>}
            </InlineForm>
          ) : (
            <>
              <span style={rowName}>{t.tag}</span>
              <span style={{ ...figureStyle, fontSize: theme.text.small, color: theme.color.inkSoft }}>{t.count}</span>
              <Button aria-label={`Rename ${t.tag}`} data-rename={t.tag} onClick={() => discardFirst(() => startRename(t.tag))} size="sm">Rename</Button>
              <Button aria-label={`Delete ${t.tag}`} data-row-action="tag" onClick={() => setConfirming(t.tag)} variant="danger" size="sm">Delete</Button>
              {confirming === t.tag && (
                <ConfirmBar
                  question={`Remove “${t.tag}” from ${plural(t.count, "place")}?`}
                  detail={t.count === 1 ? "The place stays." : "The places stay."}
                  confirmLabel="Delete tag"
                  onConfirm={() => remove(t.tag)}
                  onCancel={() => setConfirming(null)}
                  pending={deleteTag.isPending}
                  focusAfter={() => [sectionTab()]}
                />
              )}
            </>
          )}
        </Panel>
      ))}
      <p style={{ fontSize: theme.text.small, color: theme.color.inkMuted, margin: `${theme.space.xs}px 0 0` }}>Renaming a tag into an existing one merges them.</p>
    </div>
    )}</AsyncList>
  );
}
