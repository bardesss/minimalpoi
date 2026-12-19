import { useFullSettings, useUpdateSettings } from "../../queries/hooks";
import { coordError, parseCoord } from "../../lib/geo";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useSettingsForm } from "../../lib/useSettingsForm";
import { useToast } from "../Toast";
import { DEFAULT_RASTER_ATTRIBUTION } from "../../map/style";
import type { SettingsUpdate } from "../../types/api";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { ListError, SkeletonRows } from "../ui/Skeleton";
import { Field, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";

export default function MapSection() {
  const settings = useFullSettings();
  const update = useUpdateSettings();
  const { notify } = useToast();
  const s = settings.data;
  const { errors, show, clear } = useFieldErrors({ default_map_center_lat: "m-lat", default_map_center_lng: "m-lng", default_map_zoom: "m-zoom" });
  const { form, set, saved } = useSettingsForm(s && {
    tileUrl: s.map_tile_url,
    attribution: s.map_tile_attribution ?? "",
    lat: String(s.default_map_center_lat),
    lng: String(s.default_map_center_lng),
    zoom: String(s.default_map_zoom),
  });

  if (!form) {
    return settings.isError
      ? <ListError what="the map settings" onRetry={() => settings.refetch()} retrying={settings.isFetching} />
      : <SkeletonRows count={5} height={60} gap={theme.space.xl} label="Loading the map settings" />;
  }

  async function submit() {
    if (!form) return;
    const latN = parseCoord(form.lat);
    const lngN = parseCoord(form.lng);
    const zoomN = parseCoord(form.zoom);
    const wrong = {
      default_map_center_lat: coordError(form.lat, "lat"),
      default_map_center_lng: coordError(form.lng, "lng"),
      default_map_zoom: zoomN === null || zoomN < 0 || zoomN > 22 ? "Zoom runs from 0 to 22" : null,
    };
    if (show(wrong) || latN === null || lngN === null || zoomN === null) return;
    const patch: SettingsUpdate = {
      map_tile_url: form.tileUrl.trim(),
      map_tile_attribution: form.attribution.trim() || null,
      default_map_center_lat: latN,
      default_map_center_lng: lngN,
      default_map_zoom: zoomN,
    };
    try {
      await update.mutateAsync(patch);
      saved(form);
      notify("Map settings saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Field id="m-tile" label="Map tile style URL">
        {(control) => <Input {...control} value={form.tileUrl} onChange={(e) => set({ tileUrl: e.target.value })} />}
      </Field>
      <div>
        <FieldLabel htmlFor="m-attribution">Raster tile attribution</FieldLabel>
        <Input id="m-attribution" maxLength={200} placeholder={DEFAULT_RASTER_ATTRIBUTION} aria-describedby="m-attribution-help" value={form.attribution} onChange={(e) => set({ attribution: e.target.value })} />
        <p id="m-attribution-help" style={{ margin: `${theme.space.xs}px 0 0`, fontSize: theme.text.small, color: theme.color.inkSoft }}>
          Plain text, shown on the map, on shared route pages and in shared images. Leave empty to
          credit OpenStreetMap. Only used for raster tile URLs; vector styles bring their own.
        </p>
      </div>
      <div style={{ display: "flex", gap: theme.space.lg }}>
        <Field id="m-lat" label="Default center lat" error={errors.default_map_center_lat} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={form.lat} onChange={(e) => { set({ lat: e.target.value }); clear("default_map_center_lat"); }} />}
        </Field>
        <Field id="m-lng" label="Default center lng" error={errors.default_map_center_lng} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={form.lng} onChange={(e) => { set({ lng: e.target.value }); clear("default_map_center_lng"); }} />}
        </Field>
        <Field id="m-zoom" label="Default zoom" error={errors.default_map_zoom} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={form.zoom} onChange={(e) => { set({ zoom: e.target.value }); clear("default_map_zoom"); }} />}
        </Field>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button onClick={submit} pending={update.isPending} pendingLabel="Saving…" variant="primary">Save map settings</Button>
      </div>
    </div>
  );
}
