import { useRef, useState } from "react";
import { useCreateTeam, useDeleteTeam, useTeamCandidates, useTeams, useUpdateTeam } from "../../queries/hooks";
import { useAuth } from "../../auth/AuthContext";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import type { Team } from "../../types/api";
import { theme } from "../../theme";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import Checkbox from "../ui/Checkbox";
import ConfirmBar from "../ui/ConfirmBar";
import { Field, FieldLabel } from "../ui/Field";
import InlineForm from "../ui/InlineForm";
import { Input } from "../ui/Input";
import Panel from "../ui/Panel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";
import { rowName } from "./rowName";
import { sectionTab } from "./sectionTab";


interface Draft { id: number | null; name: string; memberIds: number[]; }

/** The order in which members were ticked does not matter. */
const sameMembers = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));

export default function TeamsSection() {
  const teamsQuery = useTeams();
  const candidates = useTeamCandidates().data ?? [];
  const createTeam = useCreateTeam();
  const updateTeam = useUpdateTeam();
  const deleteTeam = useDeleteTeam();
  const { user: me } = useAuth();
  const { notify } = useToast();

  const { errors, show, clear } = useFieldErrors({ name: "team-name" });
  const addRef = useRef<HTMLButtonElement | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The draft as it was when the form opened.
  const [opened, setOpened] = useState<Draft | null>(null);
  const unsaved = draft != null && opened != null && (draft.name !== opened.name || !sameMembers(draft.memberIds, opened.memberIds));
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const { discardFirst, question } = useDiscardQuestion({ dirty: unsaved, returnTo: () => cancelRef.current });

  function start(from: Draft) { setOpened(from); setDraft(from); }

  const canManage = (t: Team) => me?.role === "admin" || t.created_by === me?.id;

  function toggleMember(id: number) {
    if (!draft) return;
    setDraft({ ...draft, memberIds: draft.memberIds.includes(id) ? draft.memberIds.filter((x) => x !== id) : [...draft.memberIds, id] });
  }

  async function save() {
    if (!draft || show({ name: draft.name.trim() === "" ? "Give the team a name" : null })) return;
    const body = { name: draft.name.trim(), member_ids: draft.memberIds };
    try {
      if (draft.id == null) await createTeam.mutateAsync(body);
      else await updateTeam.mutateAsync({ id: draft.id, body });
      setDraft(null);
      notify("Team saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  function remove(t: Team) {
    deleteTeam.mutate(t.id, {
      onSuccess: () => { setConfirming(null); notify("Team deleted"); },
      onError: (e) => notify(e instanceof Error ? e.message : "Delete failed", "error"),
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xl }}>
      <AsyncList query={teamsQuery} what="the teams" rowHeight={48} empty="No teams yet.">{(items) => (
      <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
        {items.map((t) => (
          <Panel key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
            <span style={rowName}>{t.name} <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}>· {t.member_ids.length} member{t.member_ids.length === 1 ? "" : "s"}</span></span>
            {canManage(t) && <Button onClick={() => discardFirst(() => { clear("name"); start({ id: t.id, name: t.name, memberIds: t.member_ids }); })} size="sm">Edit</Button>}
            {canManage(t) && <Button aria-label={`Delete ${t.name}`} data-row-action="team" onClick={() => setConfirming(t.id)} variant="danger" size="sm">Delete</Button>}
            {confirming === t.id && (
              <ConfirmBar
                question={`Delete ${t.name}?`}
                detail="Its routes stay, but only their owner and admins can edit them."
                confirmLabel="Delete team"
                onConfirm={() => remove(t)}
                onCancel={() => setConfirming(null)}
                pending={deleteTeam.isPending}
                focusAfter={() => [addRef.current, sectionTab()]}
              />
            )}
          </Panel>
        ))}
      </div>
      )}</AsyncList>

      {draft ? (
        <InlineForm key={draft.id ?? "new"} label={draft.id == null ? "New team" : "Edit team"} returnTo={() => [addRef.current]} unsaved={unsaved}>
        <Panel style={{ padding: theme.space.xl, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
          <Field id="team-name" label="Team name" error={errors.name}>
            {(control) => <Input {...control} value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); clear("name"); }} />}
          </Field>
          <div>
            <FieldLabel>Members</FieldLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xs }}>
              {candidates.map((c) => (
                <Checkbox key={c.id} aria-label={`Member ${c.username}`} checked={draft.memberIds.includes(c.id)} onChange={() => toggleMember(c.id)}>{c.username}</Checkbox>
              ))}
            </div>
          </div>
          {question || (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button ref={cancelRef} onClick={() => { setDraft(null); clear("name"); }}>Cancel</Button>
              <Button onClick={save} pending={createTeam.isPending || updateTeam.isPending} pendingLabel="Saving…" variant="primary">Save</Button>
            </div>
          )}
        </Panel>
        </InlineForm>
      ) : (
        <Button ref={addRef} onClick={() => start({ id: null, name: "", memberIds: me ? [me.id] : [] })} style={{ alignSelf: "flex-start" }}>+ Add team</Button>
      )}
    </div>
  );
}
