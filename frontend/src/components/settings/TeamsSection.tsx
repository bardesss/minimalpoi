import { useRef, useState } from "react";
import { useCreateTeam, useDeleteTeam, useSetPreferredTeam, useTeamCandidates, useTeams, useUpdateTeam } from "../../queries/hooks";
import { useAuth } from "../../auth/AuthContext";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import type { Team } from "../../types/api";
import { theme } from "../../theme";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { Field, FieldLabel } from "../ui/Field";
import InlineForm from "../ui/InlineForm";
import { Input, Select } from "../ui/Input";
import Panel from "../ui/Panel";
import { sectionTab } from "./sectionTab";


interface Draft { id: number | null; name: string; memberIds: number[]; }

export default function TeamsSection() {
  const teamsQuery = useTeams();
  const teams = teamsQuery.data ?? [];
  const candidates = useTeamCandidates().data ?? [];
  const createTeam = useCreateTeam();
  const updateTeam = useUpdateTeam();
  const deleteTeam = useDeleteTeam();
  const setPreferred = useSetPreferredTeam();
  const { user: me } = useAuth();
  const { notify } = useToast();

  const { errors, show, clear } = useFieldErrors({ name: "team-name" });
  const addRef = useRef<HTMLButtonElement | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const canManage = (t: Team) => me?.role === "admin" || t.created_by === me?.id;
  const myTeams = teams.filter((t) => me != null && t.member_ids.includes(me.id));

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

  function changePreferred(value: string) {
    const preferredTeamId = value === "" ? null : Number(value);
    setPreferred.mutate(preferredTeamId, {
      onSuccess: () => notify("Preferred team updated"),
      onError: (e) => notify(e instanceof Error ? e.message : "Update failed", "error"),
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xl }}>
      <AsyncList query={teamsQuery} what="the teams" rowHeight={48} empty="No teams yet.">{(items) => (
      <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
        {items.map((t) => (
          <Panel key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
            <span style={{ flex: 1, fontSize: theme.text.body, fontWeight: 700 }}>{t.name} <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}>· {t.member_ids.length} member{t.member_ids.length === 1 ? "" : "s"}</span></span>
            {canManage(t) && <Button onClick={() => { clear("name"); setDraft({ id: t.id, name: t.name, memberIds: t.member_ids }); }} size="sm">Edit</Button>}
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
        <InlineForm key={draft.id ?? "new"} label={draft.id == null ? "New team" : "Edit team"} returnTo={() => [addRef.current]}>
        <Panel style={{ padding: theme.space.xl, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
          <Field id="team-name" label="Team name" error={errors.name}>
            {(control) => <Input {...control} value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); clear("name"); }} />}
          </Field>
          <div>
            <FieldLabel>Members</FieldLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xs }}>
              {candidates.map((c) => (
                <label key={c.id} style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body }}>
                  <input type="checkbox" aria-label={`Member ${c.username}`} checked={draft.memberIds.includes(c.id)} onChange={() => toggleMember(c.id)} /> {c.username}
                </label>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button onClick={() => { setDraft(null); clear("name"); }}>Cancel</Button>
            <Button onClick={save} pending={createTeam.isPending || updateTeam.isPending} pendingLabel="Saving…" variant="primary">Save</Button>
          </div>
        </Panel>
        </InlineForm>
      ) : (
        <Button ref={addRef} onClick={() => setDraft({ id: null, name: "", memberIds: me ? [me.id] : [] })} style={{ alignSelf: "flex-start" }}>+ Add team</Button>
      )}

      <div style={{ borderTop: `1px solid ${theme.color.line}`, paddingTop: 14 }}>
        <FieldLabel htmlFor="pref-team">Preferred team <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}>(visits count toward this team)</span></FieldLabel>
        <Select id="pref-team" style={{ maxWidth: 280 }} value={me?.preferred_team_id ?? ""} onChange={(e) => changePreferred(e.target.value)}>
          <option value="">None</option>
          {myTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </div>
    </div>
  );
}
