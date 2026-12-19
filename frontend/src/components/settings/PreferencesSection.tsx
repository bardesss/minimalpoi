import { useAuth } from "../../auth/AuthContext";
import { useSetPreferredTeam, useTeams } from "../../queries/hooks";
import { useToast } from "../Toast";
import { Field } from "../ui/Field";
import { Select } from "../ui/Input";

/** What only changes things for you. */
export default function PreferencesSection() {
  const teams = useTeams().data ?? [];
  const setPreferred = useSetPreferredTeam();
  const { user: me } = useAuth();
  const { notify } = useToast();
  const myTeams = teams.filter((t) => me != null && t.member_ids.includes(me.id));

  function changePreferred(value: string) {
    setPreferred.mutate(value === "" ? null : Number(value), {
      onSuccess: () => notify("Preferred team updated"),
      onError: (e) => notify(e instanceof Error ? e.message : "Update failed", "error"),
    });
  }

  return (
    <Field id="pref-team" label="Preferred team" hint="Your visits count toward this team.">
      {(control) => (
        <Select {...control} style={{ maxWidth: 280 }} value={me?.preferred_team_id ?? ""} onChange={(e) => changePreferred(e.target.value)}>
          <option value="">None</option>
          {myTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      )}
    </Field>
  );
}
