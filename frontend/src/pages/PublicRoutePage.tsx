import { useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getPublicRoute, unlockPublicRoute, type PublicRouteView } from "../api/public";
import { ApiError } from "../api/client";
import type { RouteDetail } from "../types/api";
import RouteMap from "../components/routes/RouteMap";
import RouteTimeline from "../components/routes/RouteTimeline";
import { useIsMobile } from "../lib/useMediaQuery";
import { theme } from "../theme";
import { formatDateRange } from "../lib/formatDate";
import { dayIndexByNode } from "../lib/routeDays";
import { AuthCard, AuthField } from "../components/AuthCard";

// The public view never tracks passed stops; a module-level constant so
// RouteMap gets the same Set identity every render instead of a fresh one.
const NO_PASSED: Set<number> = new Set();

/** Adapts a `PublicRouteView` into the `RouteDetail` shape `RouteTimeline`
 * expects. Includes every field it actually reads (nodes, legs, round_trip,
 * start_date, attachments — see `groupNodesByDay`); the unread `RouteSummary`
 * fields get neutral placeholders since `can_edit:false` means they're never
 * displayed or mutated. */
function routeDetailFromPublic(view: PublicRouteView): RouteDetail {
  return {
    id: 0,
    name: view.name,
    start_date: view.start_date,
    end_date: view.end_date,
    scheduled_end_date: view.scheduled_end_date,
    node_count: view.node_count,
    created_by: 0,
    owner_username: "",
    team_id: null,
    team_name: null,
    round_trip: view.round_trip,
    can_edit: false,
    // The server omits notes and poi_id from the public view; the shared route components expect them.
    nodes: view.nodes.map((n) => ({ ...n, notes: null, poi_id: null })),
    legs: view.legs,
    attachments: [],
    total_distance_m: view.total_distance_m,
    total_duration_s: view.total_duration_s,
  };
}

function CenteredMessage({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: theme.color.pageBg, padding: 24 }}>
      <p style={{ fontFamily: theme.font.ui, fontSize: theme.text.body, color: theme.color.textBody, textAlign: "center", maxWidth: 360 }}>{children}</p>
    </div>
  );
}

function PasswordGate({ token, onUnlocked }: { token: string; onUnlocked: (route: PublicRouteView) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await unlockPublicRoute(token, password);
      if (res.route) onUnlocked(res.route);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Incorrect password");
      } else if (err instanceof ApiError && err.status === 429) {
        setRateLimited(true);
        setError("Too many attempts — please wait and try again.");
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      ariaLabel="Unlock shared route"
      heading="This route is password-protected"
      onSubmit={onSubmit}
      submitLabel="Unlock"
      error={error}
      submitDisabled={busy || rateLimited}
      width={320}
    >
      <AuthField id="public-route-password" label="Password" type="password" value={password} onChange={setPassword} disabled={rateLimited} autoFocus />
    </AuthCard>
  );
}

export default function PublicRoutePage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const queryKey = ["public-route", token];
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => getPublicRoute(token),
    retry: false,
  });
  // Same per-day colouring as the itinerary beside the map (hooks run before
  // the early returns below).
  const openView = data && !data.locked ? data.route : null;
  const detail = useMemo(() => (openView ? routeDetailFromPublic(openView) : null), [openView]);
  const dayIdx = useMemo(() => (detail ? dayIndexByNode(detail) : new Map<number, number>()), [detail]);

  if (isLoading) {
    return <CenteredMessage>Loading shared route…</CenteredMessage>;
  }

  if (error) {
    if (error instanceof ApiError && error.status === 404) {
      return <CenteredMessage>This shared route isn&apos;t available (it may have been revoked or expired).</CenteredMessage>;
    }
    return <CenteredMessage>Something went wrong loading this shared route.</CenteredMessage>;
  }

  if (!data) return <CenteredMessage>Loading shared route…</CenteredMessage>;

  if (data.locked || !data.route) {
    return (
      <PasswordGate
        token={token}
        onUnlocked={(route) => qc.setQueryData(queryKey, { locked: false, route })}
      />
    );
  }

  const route = data.route;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: theme.color.pageBg }}>
      <header style={{ padding: "12px 20px", borderBottom: `1px solid ${theme.color.borderSubtle}`, background: theme.color.surface0, flex: "none" }}>
        <p style={{ margin: 0, fontSize: theme.text.small, fontWeight: 700, fontFamily: theme.font.cond, textTransform: "uppercase", letterSpacing: ".08em", color: theme.color.textPlaceholder }}>
          Read-only shared route
        </p>
        <h1 style={{ margin: "2px 0 0", fontFamily: theme.font.cond, fontSize: theme.text.title, fontWeight: 700, color: theme.color.textPrimary }}>{route.name}</h1>
        <p style={{ margin: "2px 0 0", fontSize: theme.text.small, color: theme.color.textSecondary }}>
          {formatDateRange(route.start_date, route.end_date ?? route.scheduled_end_date)}
        </p>
      </header>

      <div
        data-testid="public-route-body"
        style={{ display: "flex", flex: 1, minHeight: 0, ...(isMobile ? { flexDirection: "column", overflowY: "auto" } : {}) }}
      >
        <div
          data-testid="public-route-map"
          style={isMobile
            ? { position: "relative", height: "50dvh", flex: "none" }
            : { position: "relative", flex: 1, minHeight: 0 }}
        >
          {/* Public/anonymous view: no full POI list is fetched and there's no
             app shell to navigate into, so on-route pins fall back to the
             name-only mini card and "Open" is unavailable. The share payload
             carries neither settings toggle: routes are plainly on if a share
             resolved, and the public view gets no weather in v1. */}
          <RouteMap
            nodes={(detail ?? routeDetailFromPublic(route)).nodes}
            legs={route.legs}
            pois={[]}
            categories={[]}
            settings={{ ...route.map, routes_enabled: true, weather_enabled: false }}
            canAdd={false}
            onAddNode={() => {}}
            passedNodeIds={NO_PASSED}
            dayIndexByNode={dayIdx}
            highlightNodeId={null}
            poiById={{}}
            onOpenPoi={() => {}}
          />
        </div>
        <div
          data-testid="public-route-itinerary"
          style={isMobile
            ? { flex: "none", padding: 16, borderTop: `1px solid ${theme.color.borderSubtle}`, background: theme.color.surface0 }
            : { width: 380, flex: "none", overflowY: "auto", padding: 16, borderLeft: `1px solid ${theme.color.borderSubtle}`, background: theme.color.surface0 }}
        >
          <RouteTimeline route={detail ?? routeDetailFromPublic(route)} canEdit={false} />
        </div>
      </div>

      <footer style={{ padding: "8px 20px", textAlign: "center", flex: "none" }}>
        <p style={{ margin: 0, fontSize: theme.text.small, color: theme.color.textPlaceholder }}>Made with MinimalPOI</p>
      </footer>
    </div>
  );
}
