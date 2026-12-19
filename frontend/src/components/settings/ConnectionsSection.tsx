import { useEffect, useState } from "react";
import { useFullSettings, useUpdateSettings } from "../../queries/hooks";
import { useToast } from "../Toast";
import type { SettingsUpdate } from "../../types/api";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { ListError, SkeletonRows } from "../ui/Skeleton";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";

const nn = (s: string) => (s.trim() === "" ? null : s.trim());

export default function ConnectionsSection() {
  const settings = useFullSettings();
  const update = useUpdateSettings();
  const { notify } = useToast();
  const s = settings.data;
  const [googleKey, setGoogleKey] = useState("");
  const [nominatim, setNominatim] = useState("");

  useEffect(() => {
    if (!s) return;
    setNominatim(s.nominatim_url ?? "");
  }, [s]);

  if (!s) {
    return settings.isError
      ? <ListError what="the connections" onRetry={() => settings.refetch()} retrying={settings.isFetching} />
      : <SkeletonRows count={2} height={60} gap={theme.space.xl} label="Loading the connections" />;
  }

  async function submit() {
    const patch: SettingsUpdate = { nominatim_url: nn(nominatim) };
    if (googleKey !== "") patch.google_api_key = googleKey;
    try {
      await update.mutateAsync(patch);
      setGoogleKey("");
      notify("Connections saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Field id="c-gkey" label={<>Google API key <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}>({s.google_api_key_set ? "set" : "not set"})</span></>}>
        {(control) => <Input {...control} type="password" value={googleKey} onChange={(e) => setGoogleKey(e.target.value)} placeholder="Enter to change" />}
      </Field>
      <Field id="c-nom" label="Nominatim URL">
        {(control) => <Input {...control} value={nominatim} onChange={(e) => setNominatim(e.target.value)} />}
      </Field>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button onClick={submit} pending={update.isPending} pendingLabel="Saving…" variant="primary">Save connections</Button>
      </div>
    </div>
  );
}
