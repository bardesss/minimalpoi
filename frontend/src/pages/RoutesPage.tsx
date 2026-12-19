import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { theme } from "../theme";
import { useIsMobile } from "../lib/useMediaQuery";
import { useAuth } from "../auth/AuthContext";
import { useAddNode, useCategories, usePois, useRoute, useRoutes, useRouteWeather, useSettings, useTeams, useVersion } from "../queries/hooks";
import { useDeleteWithUndo } from "../queries/useDeletes";
import { because, ERROR_MS } from "../lib/because";
import { byFocusId, moveFocus } from "../lib/moveFocus";
import { onDialogEntry } from "../lib/useDialog";
import { useHiddenIds } from "../lib/pendingDeletes";
import type { Poi, RouteNodeKind } from "../types/api";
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
import { formatDayLabel } from "../lib/formatDayLabel";
import { listOf, plural } from "../lib/plural";
import { formatDate, formatDateRange } from "../lib/formatDate";
import { passedNodeIds } from "../lib/dayState";
import { stopStates, type StopState } from "../lib/stopState";
import { useMissingPlaces } from "../queries/useMissingPlaces";
import { useToday } from "../lib/useToday";
import { dayIndexByNode as computeDayIndexByNode, groupNodesByDay, nodesToFrame, dayForInsert, describeAdded } from "../lib/routeDays";
import { exportRoute, type RouteExportFormat } from "../api/routes";
import { triggerDownload } from "../lib/download";
import { useRouteEvents } from "../queries/useRouteEvents";
import { ApiError } from "../api/client";
import { useToast } from "../components/Toast";
import AsyncList from "../components/ui/AsyncList";
import Button from "../components/ui/Button";
import { ListError } from "../components/ui/Skeleton";
import RouteSkeleton from "../components/routes/RouteSkeleton";
import ConfirmBar from "../components/ui/ConfirmBar";
import SectionLabel from "../components/ui/SectionLabel";

export default function RoutesPage() {
  const { user, signOut } = useAuth();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const routesQuery = useRoutes();
  const settingsQuery = useSettings();
  const version = useVersion();
  const remove = useDeleteWithUndo();
  const hiddenRoutes = useHiddenIds("route");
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
  // Shared by the day strip and the map below, and the same hook the itinerary
  // uses, so the three cannot disagree about the date.
  const today = useToday();
  const toast = useToast();

  // A chip click moves both: the map follows the choice, and the highlight jumps
  // to the clicked chip straight away rather than waiting for the scroll.
  const chooseDay = useCallback((key: string | null) => {
    setChosenDay((prev) => ({ key, tick: prev.tick + 1 }));
    setVisibleDayKey(key);
    // On a touch screen nothing else clears it.
    setHoverNodeId(null);
  }, []);

  // A different route has different days; start it on Overview.
  useEffect(() => {
    setChosenDay({ key: null, tick: 0 });
    setVisibleDayKey(null);
    setConfirmDel(false);
  }, [selectedId]);

  // Going between the list and a route takes away the button that was pressed.
  // Not for an address or the browser's own Back, hence the mark.
  const cameFromRef = useRef<{ id: number | null } | null>(null);
  function goTo(id: number | null, options?: { replace?: boolean }) {
    cameFromRef.current = { id: selectedId };
    navigate(id == null ? "/routes" : "/routes/" + id, options);
  }
  useEffect(() => {
    const cameFrom = cameFromRef.current;
    cameFromRef.current = null;
    // "list" is "All routes" while a route is open.
    if (cameFrom) moveFocus(() => [...(cameFrom.id == null ? [] : byFocusId(`route:${cameFrom.id}`)), ...byFocusId("list")]);
  }, [selectedId]);

  useRouteEvents(selectedId, {
    suspended: newRouteOpen || editingRoute || timelineBusy,
    onDeleted: () => { toast.notify("This route was deleted", "error"); navigate("/routes"); },
  });

  async function onLogout() {
    try {
      await signOut();
    } catch (e) {
      toast.notify(`Couldn't log out${because(e)}`, "error", { durationMs: ERROR_MS });
      return;
    }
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
  const missingPoiIds = useMissingPlaces(routeQuery, poisQuery);
  const states = useMemo(
    () => (detail ? stopStates(detail, today, missingPoiIds) : new Map<number, StopState>()),
    [detail, today, missingPoiIds],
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
    const gi = dayGroups.findIndex((g) => g.dayKey === chosenDay.key);
    return detail && gi !== -1 ? nodesToFrame(detail.nodes, dayGroups, gi) : null;
  }, [chosenDay.key, dayGroups, detail]);
  const canAddFromMap = selectedId != null && canEdit;
  const insertPosition = (poi: Poi) => computeInsertPosition(detail?.nodes ?? [], poi, passed);
  const addNote = (poi: Poi) => (detail ? `Goes into ${formatDayLabel(dayForInsert(detail, insertPosition(poi)))}` : undefined);
  const addFromMap = (poiId: number, kind: RouteNodeKind) => {
    const poi = (poisQuery.data ?? []).find((p) => p.id === poiId);
    const position = poi ? insertPosition(poi) : null;
    addNodeFromMap.mutate({
      kind,
      poi_id: poiId,
      nights: kind === "stay" ? 1 : null,
      ...(position != null ? { position } : {}),
    }, {
      onSuccess: (after) => {
        const message = detail && describeAdded(detail, after);
        if (message) toast.notify(message);
      },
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

  function onDeleteRoute() {
    if (!detail) return;
    remove({ kind: "route", id: detail.id, name: detail.name });
    setConfirmDel(false);
    navigate("/routes", { replace: true });
  }

  const stopCount = detail?.nodes.filter((n) => n.role == null).length ?? 0;
  const alsoDeleted = detail
    ? [
        ...(stopCount > 0 ? [plural(stopCount, "stop")] : []),
        ...(detail.attachments.length > 0 ? [plural(detail.attachments.length, "file")] : []),
        ...(detail.share ? ["the public link"] : []),
      ]
    : [];

  const panel = (
    <div className="poi-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: theme.space.xl }}>
      {selectedId == null ? (
        <>
          <SectionLabel>Your routes</SectionLabel>
          <div data-focus-id="list" tabIndex={-1} role="group" aria-label="Your routes" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: theme.space.md, marginBottom: 20 }}>
            <AsyncList query={routesQuery} what="your routes" rowHeight={56} empty="No routes yet. Create your first one.">{(routes) => routes.map((r) => (
              <Button key={r.id} data-focus-id={`route:${r.id}`} variant="row" onClick={() => goTo(r.id)} style={{ padding: "10px 12px" }}>
                <div style={{ fontFamily: theme.font.ui, fontWeight: 700, fontSize: theme.text.body, color: theme.color.ink, overflowWrap: "anywhere" }}>{r.name}</div>
                <div style={{ fontSize: theme.text.small, color: theme.color.inkSoft, marginTop: theme.space.xxs }}>
                  {formatDateRange(r.start_date, r.end_date ?? r.scheduled_end_date)} · {plural(r.stop_count, "stop")} · by {r.owner_username}{r.team_name ? ` · ${r.team_name}` : ""}
                </div>
              </Button>
            ))}</AsyncList>
          </div>

          <Button variant="primary" onClick={() => setNewRouteOpen(true)}>+ New route</Button>
        </>
      ) : (
        <>
          <Button data-focus-id="list" size="sm" style={{ marginBottom: theme.space.lg }} onClick={() => goTo(null)}>← All routes</Button>
          {!detail && (
            !routeQuery.isError ? <RouteSkeleton />
            : routeQuery.error instanceof ApiError && routeQuery.error.status === 404
              ? <p role="alert" style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkSoft }}>This route doesn't exist, or it isn't shared with you.</p>
              : <ListError what="the route" onRetry={() => routeQuery.refetch()} retrying={routeQuery.isFetching} />
          )}
          {detail && (
            <>
              <div data-testid="route-title-block" style={{ minWidth: 0 }}>
                <h2 style={{ margin: `0 0 ${theme.space.xs}px`, fontFamily: theme.font.cond, fontWeight: 700, fontSize: theme.text.lead, color: theme.color.ink, overflowWrap: "anywhere" }}>{detail.name}</h2>
                <p style={{ margin: "0 0 10px", fontSize: theme.text.small, color: theme.color.inkSoft }}>
                  {formatDateRange(detail.start_date, detail.end_date ?? detail.scheduled_end_date)}
                  {detail.end_date && detail.end_date !== detail.scheduled_end_date && (
                    <span style={{ color: theme.color.inkMuted }}> · scheduled: {formatDate(detail.scheduled_end_date)}</span>
                  )}
                  {detail.team_name && <span style={{ color: theme.color.inkMuted }}> · team: {detail.team_name}</span>}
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
              <div style={{ display: "flex", gap: theme.space.md, flexWrap: "wrap", marginBottom: theme.space.lg }}>
                {canEdit && <Button style={{ padding: isMobile ? "11px 14px" : `${theme.space.sm}px ${theme.space.lg}px` }} onClick={() => setEditingRoute(true)}>Edit</Button>}
                <MenuButton
                  label="Share ▾"
                  menuLabel="Share route"
                  align="left"
                  triggerStyle={{ padding: isMobile ? "11px 14px" : `${theme.space.sm}px ${theme.space.lg}px`, whiteSpace: "nowrap" }}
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
                missingPoiIds={missingPoiIds}
              />
              {canEdit && (
                <div style={{ marginTop: 18 }}>
                  <Button onClick={() => setConfirmDel(true)}>Delete route</Button>
                  {confirmDel && (
                    <div style={{ marginTop: theme.space.lg }}>
                      <ConfirmBar
                        question={`Delete ${detail.name}?`}
                        detail={`${alsoDeleted.length > 0 ? `Also deletes ${listOf(alsoDeleted)}. ` : ""}Your saved places stay.`}
                        confirmLabel="Delete route"
                        onConfirm={onDeleteRoute}
                        onCancel={() => setConfirmDel(false)}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );

  // Deleted a moment ago, and back is still possible.
  if (selectedId != null && hiddenRoutes.has(selectedId)) return <Navigate to="/routes" replace />;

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
            addNote={addNote}
            passedNodeIds={passed}
            highlightNodeId={hoverNodeId}
            poiById={poiById}
            onOpenPoi={openPoi}
            focusNodes={focusNodes}
            focusTick={chosenDay.tick}
            states={states}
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
          onSaved={(route) => { setNewRouteOpen(false); goTo(route.id, { replace: onDialogEntry() }); }}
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
