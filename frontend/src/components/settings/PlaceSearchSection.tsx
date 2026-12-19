import { useFullSettings, useUpdateSettings } from "../../queries/hooks";
import { useSettingsForm } from "../../lib/useSettingsForm";
import { useToast } from "../Toast";
import type { SettingsUpdate } from "../../types/api";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { ListError, SkeletonRows } from "../ui/Skeleton";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";

const nn = (s: string) => (s.trim() === "" ? null : s.trim());

/** What finds and fills in places: a Google key, or a Nominatim server. */
export default function PlaceSearchSection() {
  const settings = useFullSettings();
  const update = useUpdateSettings();
  const { notify } = useToast();
  const s = settings.data;
  const { form, set, saved } = useSettingsForm(s && { googleKey: "", nominatim: s.nominatim_url ?? "" });

  if (!s || !form) {
    return settings.isError
      ? <ListError what="the place search settings" onRetry={() => settings.refetch()} retrying={settings.isFetching} />
      : <SkeletonRows count={2} height={60} gap={theme.space.xl} label="Loading the place search settings" />;
  }

  async function submit() {
    if (!form) return;
    const patch: SettingsUpdate = { nominatim_url: nn(form.nominatim) };
    if (form.googleKey !== "") patch.google_api_key = form.googleKey;
    try {
      await update.mutateAsync(patch);
      saved(form);
      notify("Place search saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Field id="c-gkey" label={<>Google API key <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}>({s.google_api_key_set ? "set" : "not set"})</span></>}>
        {(control) => <Input {...control} type="password" value={form.googleKey} onChange={(e) => set({ googleKey: e.target.value })} placeholder="Enter to change" />}
      </Field>
      <Field id="c-nom" label="Nominatim URL">
        {(control) => <Input {...control} value={form.nominatim} onChange={(e) => set({ nominatim: e.target.value })} />}
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button onClick={submit} pending={update.isPending} pendingLabel="Saving…" variant="primary">Save place search</Button>
      </div>
    </div>
  );
}
