import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { dangerButtonStyle, ghostButtonStyle, primaryButtonStyle, theme } from "../theme";
import { useIsMobile } from "../lib/useMediaQuery";
import { useAuth } from "../auth/AuthContext";
import { useAddNode, useCategories, useDeleteRoute, usePois, useRoute, useRoutes, useRouteWeather, useSettings, useTeams, useVersion } from "../queries/hooks";
import type { RouteNodeKind } from "../types/api";
import { poisNotInRoute } from "../map/routePois";
import { computeInsertPosition } from "../map/insertPosition";
import AppLayout from "../components/AppLayout";
import RouteTimeline from "../components/routes/RouteTimeline";
import RouteMap from "../components/routes/RouteMap";
import DayTabs from "../components/routes/DayTabs";
import MenuButton, { type MenuItem } from "../components/MenuButton";
import SettingsModal from "../components/SettingsModal";
import ShareImageModal from "../components/routes/ShareImageModal";
import ShareLinkModal from "../components/routes/ShareLinkModal";
import RouteFormModal from "../components/routes/RouteFormModal";
import { formatTravel } from "../lib/formatTravel";
import { formatDate, formatDateRange } from "../lib/formatDate";
import { passedNodeIds } from "../lib/dayState";
import { useToday } from "../lib/useToday";
import { dayIndexByNode as computeDayIndexByNode, groupNodesByDay } from "../lib/routeDays";
import { exportRoute, type RouteExportFormat } from "../api/routes";
import { triggerDownload } from "../lib/download";
import { useRouteEvents } from "../queries/useRouteEvents";
import { ApiError } from "../api/client";
import { useToast } from "../components/Toast";

const sectionLabel = { fontSize: theme.text.small, fontWeight: 700, fontFamily: theme.font.cond, textTransform: "uppercase", letterSpacing: ".08em", color: theme.color.textPlaceholder, margin: "0 0 8px" } as const;

export default function RoutesPage() {
  const { user, signOut } = useAuth();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const routesQuery = useRoutes();
  const settingsQuery = useSettings();
  const version = useVersion();
  const deleteRoute = useDeleteRoute();
  const teamsQuery = useTeams();

  const { id: routeIdParam } = useParams();
  // Selection lives in the URL (/routes/:id) so refresh, deep-link, and browser
  // back all work. A non-numeric/garbage id falls back to the list.
  const selectedId = routeIdParam != null && /^\d+$/.test(routeIdParam) ? Number(routeIdParam) : null;
  const routeQuery = useRoute(selectedId);
  const poisQuery = usePois();
  const categoriesQuery = useCategories();
  const addNodeFromMap = useAddNode(selectedId ?? -1);
  const [newRouteOpen, setNewRouteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLinkOpen, setShareLinkOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [hoverNodeId, setHoverNodeId] = useState<number | null>(null);
  const [timelineBusy, setTimelineBusy] = useState(false);
  // "Which day is the chip highlight on" and "which day is the map framing" are
  // two different questions, so they are two separate pieces of state. The chips
  // answer both, in opposite directions:
  //
  //  - `chosenDay` is the day the user CLICKED. It scrolls the itinerary there
  //    and frames the map on it (via `focusNodes`). Only a click writes it.
  //  - `visibleDayKey` is the day the itinerary is scrolled to, reported by the
  //    timeline's scrollspy. It paints the active chip and nothing else.
  //
  // Keeping them apart is the point: if scrolling wrote the day the map reads,
  // every flick of the itinerary would refit the camera and the map would chase
  // the user's thumb. `tick` rises on each click so clicking a chip scrolls
  // there even when it is already the chosen day.
  const [chosenDay, setChosenDay] = useState<{ key: string | null; tick: number }>({ key: null, tick: 0 });
  const [visibleDayKey, setVisibleDayKey] = useState<string | null>(null);
  // Shared by the day strip below and the map's passed-stop dimming, and the
  // same hook the itinerary uses, so the three cannot disagree about the date.
  const today = useToday();
  const toast = useToast();

  // A chip click moves both: the map follows the choice, and the highlight jumps
  // to the clicked chip straight away rather than waiting for the scroll.
  const chooseDay = useCallback((key: string | null) => {
    setChosenDay((prev) => ({ key, tick: prev.tick + 1 }));
    setVisibleDayKey(key);
  }, []);

  // A different route has different days; start it on Overview.
  useEffect(() => {
    setChosenDay({ key: null, tick: 0 });
    setVisibleDayKey(null);
  }, [selectedId]);

  useRouteEvents(selectedId, {
    suspended: newRouteOpen || editingRoute || timelineBusy,
    onDeleted: () => { toast.notify("This route was deleted", "error"); navigate("/routes"); },
  });

  async function onLogout() {
    await signOut();
    navigate("/login", { replace: true });
  }


  const detail = routeQuery.data;
  const canEdit = detail?.can_edit ?? false;
  const nearbyPois = useMemo(
    () => poisNotInRoute(poisQuery.data ?? [], detail?.nodes ?? []),
    [poisQuery.data, detail?.nodes],
  );
  // Full POI lookup (not the nearby-only `nearbyPois`) so on-route pins can
  // resolve their linked POI for the mini card.
  const poiById = useMemo(
    () => Object.fromEntries((poisQuery.data ?? []).map((p) => [p.id, p])),
    [poisQuery.data],
  );
  // Cross-route navigation (routes page → map page): remounts AppShell so the
  // ?place= deep-link (Task 3) fires on mount.
  const openPoi = (id: number) => navigate("/?place=" + id);
  const passed = useMemo(
    () => (detail ? passedNodeIds(detail, today) : new Set<number>()),
    [detail, today],
  );
  // Per-day forecast, keyed by the day cards' ISO dayKey. Nothing is requested
  // while the admin toggle is off, and an empty map leaves every header as it
  // was — so a failed or disabled lookup costs the itinerary nothing.
  const weatherQuery = useRouteWeather(selectedId, settingsQuery.data?.weather_enabled ?? false);
  const forecastByDay = useMemo(
    () => Object.fromEntries((weatherQuery.data?.days ?? []).map((d) => [d.date, d])),
    [weatherQuery.data],
  );
  const dayIndexByNode = useMemo(
    () => (detail ? computeDayIndexByNode(detail) : new Map<number, number>()),
    [detail],
  );
  // The same grouping the timeline's day cards use (middle nodes only, since
  // the pinned start/end carry no day), so a chip's dayKey always matches a card.
  const dayGroups = useMemo(() => {
    if (!detail) return [];
    return groupNodesByDay({ ...detail, nodes: detail.nodes.filter((n) => n.role == null) });
  }, [detail]);
  // The nodes the map frames for the chosen day, including the previous day's
  // last node so the drive into the day is in frame — the same rule
  // `dayWaypoints` uses for the day's navigation export. Overview gives null,
  // which means the whole route.
  //
  // Derived from `chosenDay` and never from `visibleDayKey`: scrolling the
  // itinerary must not touch the camera.
  const focusNodes = useMemo(() => {
    if (chosenDay.key == null) return null;
    const gi = dayGroups.findIndex((g) => g.dayKey === chosenDay.key);
    if (gi === -1) return null;
    const prev = gi > 0 ? dayGroups[gi - 1].nodes : [];
    const inbound = prev[prev.length - 1];
    return [...(inbound ? [inbound] : []), ...dayGroups[gi].nodes];
  }, [chosenDay.key, dayGroups]);
  const canAddFromMap = selectedId != null && canEdit;
  const addFromMap = (poiId: number, kind: RouteNodeKind) => {
    const poi = (poisQuery.data ?? []).find((p) => p.id === poiId);
    const position = poi ? computeInsertPosition(detail?.nodes ?? [], poi, passed) : null;
    addNodeFromMap.mutate({
      kind,
      poi_id: poiId,
      nights: kind === "stay" ? 1 : null,
      ...(position != null ? { position } : {}),
    });
  };
  const teams = teamsQuery.data ?? [];
  const myTeams = user?.role === "admin" ? teams : teams.filter((t) => user != null && t.member_ids.includes(user.id));

  async function onExport(format: RouteExportFormat) {
    if (!detail) return;
    try {
      triggerDownload(await exportRoute(detail.id, format), `${detail.name}.${format}`);
    } catch (err) {
      toast.notify(err instanceof ApiError ? err.message : "Export failed", "error");
    }
  }

  const shareItems: MenuItem[] = detail
    ? [
        { key: "geojson", label: "Export GeoJSON", onSelect: () => onExport("geojson") },
        { key: "gpx", label: "Export GPX", onSelect: () => onExport("gpx") },
        { key: "kml", label: "Export KML", onSelect: () => onExport("kml") },
        ...(detail.nodes.length > 0 ? [{ key: "image", label: "Share image", onSelect: () => setShareOpen(true) }] : []),
        ...(canEdit ? [{ key: "link", label: "Public link", onSelect: () => setShareLinkOpen(true) }] : []),
      ]
    : [];

  async function onDeleteRoute() {
    if (!detail) return;
    await deleteRoute.mutateAsync(detail.id);
    setConfirmDel(false);
    navigate("/routes");
  }


  const panel = (
    <div className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
      {selectedId == null ? (
        <>
          <p style={sectionLabel}>Your routes</p>
          {routesQuery.isLoading && <p style={{ fontSize: theme.text.body, color: theme.color.textPlaceholder }}>Loading…</p>}
          <div style={{ display: "grid", gap: 8, marginBottom: 20 }}>
            {(routesQuery.data ?? []).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate("/routes/" + r.id)}
                className="hover-row"
                style={{ textAlign: "left", padding: "10px 12px", borderRadius: theme.radius.card, border: `1px solid ${theme.color.borderStd}`, background: theme.color.surface0, cursor: "pointer" }}
              >
                <div style={{ fontFamily: theme.font.ui, fontWeight: 700, fontSize: theme.text.body, color: theme.color.textPrimary }}>{r.name}</div>
                <div style={{ fontSize: theme.text.small, color: theme.color.textSecondary, marginTop: 2 }}>
                  {formatDateRange(r.start_date, r.end_date ?? r.scheduled_end_date)} · {r.node_count} stops · by {r.owner_username}{r.team_name ? ` · ${r.team_name}` : ""}
                </div>
              </button>
            ))}
            {routesQuery.data?.length === 0 && (
              <p style={{ margin: 0, fontSize: theme.text.body, color: theme.color.textPlaceholder }}>No routes yet. Create your first one.</p>
            )}
          </div>

          <button type="button" className="hover-btn-primary" style={primaryButtonStyle} onClick={() => setNewRouteOpen(true)}>+ New route</button>
        </>
      ) : (
        <>
          <button type="button" className="hover-btn" style={{ ...ghostButtonStyle, padding: "6px 12px", marginBottom: 12 }} onClick={() => navigate("/routes")}>← All routes</button>
          {routeQuery.isLoading && <p style={{ fontSize: theme.text.body, color: theme.color.textPlaceholder }}>Loading…</p>}
          {detail && (
            <>
              <div data-testid="route-title-block" style={{ minWidth: 0 }}>
                <h2 style={{ margin: "0 0 4px", fontFamily: theme.font.cond, fontWeight: 700, fontSize: theme.text.lead, color: theme.color.textPrimary }}>{detail.name}</h2>
                <p style={{ margin: "0 0 10px", fontSize: theme.text.small, color: theme.color.textSecondary }}>
                  {formatDateRange(detail.start_date, detail.end_date ?? detail.scheduled_end_date)}
                  {detail.end_date && detail.end_date !== detail.scheduled_end_date && (
                    <span style={{ color: theme.color.textPlaceholder }}> · scheduled: {formatDate(detail.scheduled_end_date)}</span>
                  )}
                  {detail.team_name && <span style={{ color: theme.color.textPlaceholder }}> · team: {detail.team_name}</span>}
                  {detail.total_distance_m > 0 && <> · {formatTravel(detail.total_distance_m, detail.total_duration_s)}</>}
                </p>
              </div>
              {dayGroups.length > 0 && (
                <DayTabs
                  groups={dayGroups}
                  nodes={detail.nodes}
                  activeKey={visibleDayKey}
                  onSelect={chooseDay}
                  today={today}
                />
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                {canEdit && <button type="button" className="hover-btn" style={{ ...ghostButtonStyle, padding: isMobile ? "11px 14px" : "6px 12px" }} onClick={() => setEditingRoute(true)}>Edit</button>}
                <MenuButton
                  label="Share ▾"
                  menuLabel="Share route"
                  align="left"
                  triggerStyle={{ ...ghostButtonStyle, padding: isMobile ? "11px 14px" : "6px 12px", whiteSpace: "nowrap" }}
                  items={shareItems}
                />
              </div>
              <RouteTimeline
                route={detail}
                canEdit={canEdit}
                onHoverNode={setHoverNodeId}
                onInteractingChange={setTimelineBusy}
                poiById={poiById}
                categories={categoriesQuery.data ?? []}
                forecastByDay={forecastByDay}
                focusDayKey={chosenDay.key}
                focusTick={chosenDay.tick}
                onVisibleDayChange={setVisibleDayKey}
              />
              {canEdit && (
                <div style={{ marginTop: 18 }}>
                  {confirmDel ? (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" style={dangerButtonStyle} onClick={onDeleteRoute} disabled={deleteRoute.isPending}>Confirm delete</button>
                      <button type="button" className="hover-btn" style={ghostButtonStyle} onClick={() => setConfirmDel(false)}>Cancel</button>
                    </div>
                  ) : (
                    <button type="button" className="hover-btn" style={ghostButtonStyle} onClick={() => setConfirmDel(true)}>Delete route</button>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      <AppLayout
        routesEnabled={settingsQuery.data?.routes_enabled ?? false}
        sheetLabel="Routes"
        collapsed={collapsed}
        onCollapse={() => setCollapsed(true)}
        onExpand={() => setCollapsed(false)}
        reopenLabel="» Routes"
        sidebar={panel}
        main={settingsQuery.data ? (
          <RouteMap
            nodes={detail?.nodes ?? []}
            legs={detail?.legs ?? []}
            dayIndexByNode={dayIndexByNode}
            pois={nearbyPois}
            categories={categoriesQuery.data ?? []}
            settings={settingsQuery.data}
            canAdd={canAddFromMap}
            onAddNode={addFromMap}
            passedNodeIds={passed}
            highlightNodeId={hoverNodeId}
            poiById={poiById}
            onOpenPoi={openPoi}
            focusNodes={focusNodes}
          />
        ) : null}
        account={{
          username: user?.username ?? "",
          role: user?.role ?? "member",
          onLogout,
          onOpenSettings: () => setSettingsModalOpen(true),
          updateAvailable: version.data?.update_available ?? false,
        }}
      />
      {settingsModalOpen && <SettingsModal onClose={() => setSettingsModalOpen(false)} />}
      {shareOpen && detail && settingsQuery.data && (
        <ShareImageModal route={detail} settings={settingsQuery.data} onClose={() => setShareOpen(false)} />
      )}
      {shareLinkOpen && detail && <ShareLinkModal route={detail} onClose={() => setShareLinkOpen(false)} />}
      {newRouteOpen && (
        <RouteFormModal
          teams={myTeams.map((t) => ({ id: t.id, name: t.name }))}
          existing={null}
          onClose={() => setNewRouteOpen(false)}
          onSaved={(route) => { setNewRouteOpen(false); navigate("/routes/" + route.id); }}
        />
      )}
      {editingRoute && detail && (
        <RouteFormModal
          teams={myTeams.map((t) => ({ id: t.id, name: t.name }))}
          existing={detail}
          onClose={() => setEditingRoute(false)}
          onSaved={() => setEditingRoute(false)}
        />
      )}
    </>
  );
}
