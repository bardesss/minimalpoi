import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useFullSettings, useUpdateSettings } from "../../queries/hooks";
import { useSettingsForm } from "../../lib/useSettingsForm";
import { useToast } from "../Toast";
import { theme } from "../../theme";
import Button from "../ui/Button";
import Checkbox from "../ui/Checkbox";
import ConfirmBar from "../ui/ConfirmBar";
import { ListError, SkeletonRows } from "../ui/Skeleton";

const strong = { fontWeight: 700 } as const;

export default function FeaturesSection() {
  const settings = useFullSettings();
  const update = useUpdateSettings();
  const { notify } = useToast();
  const s = settings.data;
  const { form, set, saved } = useSettingsForm(s && { cookie_secure: s.cookie_secure, routes_enabled: s.routes_enabled, weather_enabled: s.weather_enabled });
  const [askingCookie, setAskingCookie] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);

  if (!s || !form) {
    return settings.isError
      ? <ListError what="the features" onRetry={() => settings.refetch()} retrying={settings.isFetching} />
      : <SkeletonRows count={3} height={44} gap={theme.space.xl} label="Loading the features" />;
  }

  function closeQuestion() {
    flushSync(() => setAskingCookie(false));
    // The question took the place of the save button, so the focus has nowhere
    // to go back to by itself.
    if (document.activeElement === document.body) saveRef.current?.focus();
  }

  async function submit(cookieAccepted = false) {
    if (!form) return;
    // Turning this on from a page that isn't HTTPS sets a cookie the browser
    // will discard, signing the admin out on the next request, and the toggle
    // that undoes it lives behind that login. Warn before it happens.
    if (!cookieAccepted && form.cookie_secure && !settings.data?.cookie_secure && window.location.protocol !== "https:") {
      setAskingCookie(true);
      return;
    }
    try {
      await update.mutateAsync(form);
      saved(form);
      notify("Features saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
    if (cookieAccepted) closeQuestion();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Checkbox style={strong} checked={form.routes_enabled} onChange={(on) => set({ routes_enabled: on })}>Enable Route planner (adds the Routes view)</Checkbox>
      <div>
        <Checkbox style={strong} checked={form.weather_enabled} onChange={(on) => set({ weather_enabled: on })}>Show weather on routes</Checkbox>
        {/* A self-hosting audience wants to know exactly what leaves the server
            before turning this on, so spell it out rather than link to a doc. */}
        <p style={{ margin: `${theme.space.xs}px 0 0 ${theme.space.xxl}px`, fontSize: theme.text.small, color: theme.color.inkSoft }}>
          Off by default. When on, the server (never your browser) asks{" "}
          <strong style={strong}>open-meteo.com</strong> for a daily forecast and sends
          only the coordinates of each day&rsquo;s first stop, rounded to 2 decimal places (about
          1 km), plus the trip dates. No key or account is needed, nothing identifying you is sent,
          and forecasts are cached for an hour.
        </p>
      </div>
      <Checkbox style={strong} checked={form.cookie_secure} onChange={(on) => { set({ cookie_secure: on }); setAskingCookie(false); }}>Secure cookie (enable behind HTTPS)</Checkbox>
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
          <Button ref={saveRef} onClick={() => submit()} pending={update.isPending} pendingLabel="Saving…" variant="primary">Save features</Button>
        </div>
      )}
    </div>
  );
}
