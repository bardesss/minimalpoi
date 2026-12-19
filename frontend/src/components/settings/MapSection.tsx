import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useFullSettings, useUpdateSettings } from "../../queries/hooks";
import { coordError, parseCoord } from "../../lib/geo";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import { DEFAULT_RASTER_ATTRIBUTION } from "../../map/style";
import type { SettingsUpdate } from "../../types/api";
import { theme } from "../../theme";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { ListError, SkeletonRows } from "../ui/Skeleton";
import { Field, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";


export default function MapSection() {
  const settings = useFullSettings();
  const update = useUpdateSettings();
  const { notify } = useToast();
  const s = settings.data;
  const { errors, show, clear } = useFieldErrors({ default_map_center_lat: "m-lat", default_map_center_lng: "m-lng", default_map_zoom: "m-zoom" });
  const [tileUrl, setTileUrl] = useState("");
  const [attribution, setAttribution] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [zoom, setZoom] = useState("");
  const [cookieSecure, setCookieSecure] = useState(false);
  const [askingCookie, setAskingCookie] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const [routesEnabled, setRoutesEnabled] = useState(false);
  const [weatherEnabled, setWeatherEnabled] = useState(false);

  useEffect(() => {
    if (!s) return;
    setTileUrl(s.map_tile_url);
    setAttribution(s.map_tile_attribution ?? "");
    setLat(String(s.default_map_center_lat));
    setLng(String(s.default_map_center_lng));
    setZoom(String(s.default_map_zoom));
    setCookieSecure(s.cookie_secure);
    setRoutesEnabled(s.routes_enabled);
    setWeatherEnabled(s.weather_enabled);
  }, [s]);

  if (!s) {
    return settings.isError
      ? <ListError what="the map settings" onRetry={() => settings.refetch()} retrying={settings.isFetching} />
      : <SkeletonRows count={5} height={60} gap={theme.space.xl} label="Loading the map settings" />;
  }

  function closeQuestion() {
    flushSync(() => setAskingCookie(false));
    // The question took the place of the save button, so the focus has nowhere
    // to go back to by itself.
    if (document.activeElement === document.body) saveRef.current?.focus();
  }

  async function submit(cookieAccepted = false) {
    const latN = parseCoord(lat);
    const lngN = parseCoord(lng);
    const zoomN = parseCoord(zoom);
    const wrong = {
      default_map_center_lat: coordError(lat, "lat"),
      default_map_center_lng: coordError(lng, "lng"),
      default_map_zoom: zoomN === null || zoomN < 0 || zoomN > 22 ? "Zoom runs from 0 to 22" : null,
    };
    if (show(wrong) || latN === null || lngN === null || zoomN === null) {
      setAskingCookie(false);
      return;
    }
    // Turning this on from a page that isn't HTTPS sets a cookie the browser
    // will discard, signing the admin out on the next request — and the toggle
    // that undoes it lives behind that login. Warn before it happens.
    if (!cookieAccepted && cookieSecure && !settings.data?.cookie_secure && window.location.protocol !== "https:") {
      setAskingCookie(true);
      return;
    }
    const patch: SettingsUpdate = {
      map_tile_url: tileUrl.trim(),
      map_tile_attribution: attribution.trim() || null,
      cookie_secure: cookieSecure,
      routes_enabled: routesEnabled,
      weather_enabled: weatherEnabled,
      default_map_center_lat: latN,
      default_map_center_lng: lngN,
      default_map_zoom: zoomN,
    };
    try {
      await update.mutateAsync(patch);
      notify("Map settings saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
    if (cookieAccepted) closeQuestion();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Field id="m-tile" label="Map tile style URL">
        {(control) => <Input {...control} value={tileUrl} onChange={(e) => setTileUrl(e.target.value)} />}
      </Field>
      <div>
        <FieldLabel htmlFor="m-attribution">Raster tile attribution</FieldLabel>
        <Input id="m-attribution" maxLength={200} placeholder={DEFAULT_RASTER_ATTRIBUTION} aria-describedby="m-attribution-help" value={attribution} onChange={(e) => setAttribution(e.target.value)} />
        <p id="m-attribution-help" style={{ margin: `${theme.space.xs}px 0 0`, fontSize: theme.text.small, color: theme.color.inkSoft }}>
          Plain text, shown on the map, on shared route pages and in shared images. Leave empty to
          credit OpenStreetMap. Only used for raster tile URLs; vector styles bring their own.
        </p>
      </div>
      <div style={{ display: "flex", gap: theme.space.lg }}>
        <Field id="m-lat" label="Default center lat" error={errors.default_map_center_lat} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={lat} onChange={(e) => { setLat(e.target.value); clear("default_map_center_lat"); }} />}
        </Field>
        <Field id="m-lng" label="Default center lng" error={errors.default_map_center_lng} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={lng} onChange={(e) => { setLng(e.target.value); clear("default_map_center_lng"); }} />}
        </Field>
        <Field id="m-zoom" label="Default zoom" error={errors.default_map_zoom} style={{ flex: 1 }}>
          {(control) => <Input {...control} value={zoom} onChange={(e) => { setZoom(e.target.value); clear("default_map_zoom"); }} />}
        </Field>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body, fontWeight: 700 }}>
        <input type="checkbox" checked={cookieSecure} onChange={(e) => { setCookieSecure(e.target.checked); setAskingCookie(false); }} /> Secure cookie (enable behind HTTPS)
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body, fontWeight: 700 }}>
        <input type="checkbox" checked={routesEnabled} onChange={(e) => setRoutesEnabled(e.target.checked)} /> Enable Route planner (adds the Routes view)
      </label>
      <div>
        <label style={{ display: "flex", alignItems: "center", gap: theme.space.md, fontSize: theme.text.body, fontWeight: 700 }}>
          <input type="checkbox" checked={weatherEnabled} onChange={(e) => setWeatherEnabled(e.target.checked)} /> Show weather on routes
        </label>
        {/* A self-hosting audience wants to know exactly what leaves the server
            before turning this on, so spell it out rather than link to a doc. */}
        <p style={{ margin: `${theme.space.xs}px 0 0 ${theme.space.xxl}px`, fontSize: theme.text.small, color: theme.color.inkSoft }}>
          Off by default. When on, the server (never your browser) asks{" "}
          <strong style={{ fontWeight: 700 }}>open-meteo.com</strong> for a daily forecast and sends
          only the coordinates of each day&rsquo;s first stop, rounded to 2 decimal places (about
          1 km), plus the trip dates. No key or account is needed, nothing identifying you is sent,
          and forecasts are cached for an hour.
        </p>
      </div>
      {askingCookie ? (
        <ConfirmBar
          question="Turn on secure cookies?"
          detail="This page is not on https://, so your browser will reject the login cookie and you will be signed out. You can only turn this off again from inside the app. Continue only if you normally reach MinimalPOI over HTTPS."
          confirmLabel="Turn on and save"
          pending={update.isPending}
          onConfirm={() => submit(true)}
          onCancel={closeQuestion}
        />
      ) : (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button ref={saveRef} onClick={() => submit()} pending={update.isPending} pendingLabel="Saving…" variant="primary">Save map settings</Button>
        </div>
      )}
    </div>
  );
}
