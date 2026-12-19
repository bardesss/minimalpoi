import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createCategory, deleteCategory, getCategories, updateCategory } from "../api/categories";
import { checkDuplicate, createPoi, getPois, updatePoi } from "../api/pois";
import { getFullSettings, getSettings, updateSettings } from "../api/settings";
import { deleteTag, getTags, renameTag } from "../api/tags";
import { createToken, getTokens, revokeToken } from "../api/tokens";
import type { CategoryCreate, CategoryUpdate, CommentCreate, Poi, PoiCreate, PoiUpdate, SettingsUpdate, UserCreate, UserUpdate, TeamCreate, VisitUpsert } from "../types/api";
import { addComment, deleteComment, deleteVisit, getComments, getMyVisits, getVisits, updateComment, upsertVisit } from "../api/poiActions";
import { enrichUrl } from "../api/enrich";
import { uploadImage } from "../api/images";
import { getPlaceDraft, searchPlaces } from "../api/places";
import { importPois } from "../api/portability";
import { restoreBackup } from "../api/backup";
import { getVersion } from "../api/version";
import { createUser, deleteUser, getUsers, updateUser } from "../api/users";
import { createTeam, deleteTeam, getTeamCandidates, getTeams, setPreferredTeam, updateTeam } from "../api/teams";
import { ApiError } from "../api/client";
import { useToast } from "../components/Toast";
import { because, ERROR_MS } from "../lib/because";
import { inputMark } from "../lib/inputMark";
import { byFocusId, moveFocus, REDRAW_MS } from "../lib/moveFocus";
import { useHiddenIds } from "../lib/pendingDeletes";
import { useAuth } from "../auth/AuthContext";
import {
  addNode, createRoute, deleteRoute, getRoute, getRoutes,
  getRouteWeather, updateNode, updateRoute, uploadRouteAttachment,
} from "../api/routes";
import type { RouteCreate, RouteDetail, RouteNodeCreate, RouteNodeUpdate, RouteSummary, RouteUpdate } from "../types/api";

/** The places, without the ones waiting to be deleted (see pendingDeletes). */
export function usePois() {
  const hidden = useHiddenIds("poi");
  const select = useCallback((pois: Poi[]) => (hidden.size ? pois.filter((p) => !hidden.has(p.id)) : pois), [hidden]);
  return useQuery({ queryKey: ["pois"], queryFn: getPois, select });
}

export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: getCategories });
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: getSettings });
}

// Splice the cached ["pois"] list from a single row instead of refetching the
// whole set. Returns true when the list was cached and patched; false ⇒ caller
// falls back to invalidate.
function patchPois(qc: ReturnType<typeof useQueryClient>, fn: (old: Poi[]) => Poi[]): boolean {
  const current = qc.getQueryData<Poi[]>(["pois"]);
  if (!current) return false;
  qc.setQueryData<Poi[]>(["pois"], fn(current));
  return true;
}

export function useCreatePoi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PoiCreate) => createPoi(body),
    onSuccess: (created) => {
      if (!patchPois(qc, (old) => [...old, created])) qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useUpdatePoi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: PoiUpdate }) => updatePoi(id, body),
    onSuccess: (updated) => {
      if (!patchPois(qc, (old) => old.map((p) => (p.id === updated.id ? updated : p)))) {
        qc.invalidateQueries({ queryKey: ["pois"] });
      }
    },
  });
}

export function useCheckDuplicate() {
  return useMutation({ mutationFn: checkDuplicate });
}

export function useEnrich() {
  return useMutation({ mutationFn: (url: string) => enrichUrl(url) });
}

export function useUploadImage() {
  return useMutation({ mutationFn: (file: File) => uploadImage(file) });
}

export function useSearchPlaces() {
  return useMutation({ mutationFn: (query: string) => searchPlaces(query) });
}

export function usePlaceDraft() {
  return useMutation({ mutationFn: (placeId: string) => getPlaceDraft(placeId) });
}

export function useImportPois() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => importPois(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pois"] }),
  });
}

export function useRestoreBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => restoreBackup(file),
    onSuccess: () => {
      // A restore replaces everything — refetch the lot. Keys are prefix-matched,
      // so ["settings"] already covers ["settings","full"] and ["visits"] covers
      // both the per-POI queries and ["visits","me"] — list only the roots.
      for (const key of [["pois"], ["categories"], ["settings"], ["tags"], ["users"], ["teams"], ["visits"], ["comments"]]) {
        qc.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useFullSettings(enabled = true) {
  return useQuery({ queryKey: ["settings", "full"], queryFn: getFullSettings, enabled });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsUpdate) => updateSettings(patch),
    onSuccess: (now) => {
      // A form drops what was typed once it is saved, and needs the new values then.
      qc.setQueryData(["settings", "full"], now);
      qc.invalidateQueries({ queryKey: ["settings", "full"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CategoryCreate) => createCategory(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: CategoryUpdate }) => updateCategory(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCategory(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useTags() {
  return useQuery({ queryKey: ["tags"], queryFn: getTags });
}

export function useRenameTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ oldTag, newTag }: { oldTag: string; newTag: string }) => renameTag(oldTag, newTag),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tags"] });
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useDeleteTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tag: string) => deleteTag(tag),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tags"] });
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useTokens() {
  return useQuery({ queryKey: ["tokens"], queryFn: getTokens });
}

export function useCreateToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createToken(name),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }),
  });
}

export function useRevokeToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => revokeToken(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }),
  });
}

export function useVersion() {
  return useQuery({ queryKey: ["version"], queryFn: getVersion, staleTime: 60 * 60 * 1000 });
}

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: getUsers });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UserCreate) => createUser(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UserUpdate }) => updateUser(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useTeams() {
  return useQuery({ queryKey: ["teams"], queryFn: getTeams });
}

export function useTeamCandidates() {
  return useQuery({ queryKey: ["teams", "candidates"], queryFn: getTeamCandidates });
}

export function useCreateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TeamCreate) => createTeam(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teams"] }),
  });
}

export function useUpdateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: TeamCreate }) => updateTeam(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teams"] }),
  });
}

export function useDeleteTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteTeam(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teams"] }),
  });
}

export function useSetPreferredTeam() {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: (preferredTeamId: number | null) => setPreferredTeam(preferredTeamId),
    onSuccess: () => refreshUser(),
  });
}

export function useVisits(poiId: number) {
  return useQuery({ queryKey: ["visits", poiId], queryFn: () => getVisits(poiId) });
}
export function useMyVisits() {
  return useQuery({ queryKey: ["visits", "me"], queryFn: getMyVisits });
}
export function useUpsertVisit(poiId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: VisitUpsert) => upsertVisit(poiId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visits", poiId] });
      qc.invalidateQueries({ queryKey: ["visits", "me"] });
      // A visit changes the POI's avg_rating/rating_count, which the sidebar
      // renders and sortPois sorts by — and upsertVisit returns only the Visit,
      // so the recomputed aggregate has to come from a refetch.
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}
export function useDeleteVisit(poiId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteVisit(poiId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visits", poiId] });
      qc.invalidateQueries({ queryKey: ["visits", "me"] });
      qc.invalidateQueries({ queryKey: ["pois"] });
    },
  });
}

export function useComments(poiId: number) {
  return useQuery({ queryKey: ["comments", poiId], queryFn: () => getComments(poiId) });
}
export function useAddComment(poiId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CommentCreate) => addComment(poiId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comments", poiId] }),
  });
}
export function useUpdateComment(poiId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, text }: { commentId: number; text: string }) => updateComment(poiId, commentId, text),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comments", poiId] }),
  });
}
export function useDeleteComment(poiId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commentId: number) => deleteComment(poiId, commentId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comments", poiId] }),
  });
}

export function useRoutes() {
  const hidden = useHiddenIds("route");
  const select = useCallback((routes: RouteSummary[]) => (hidden.size ? routes.filter((r) => !hidden.has(r.id)) : routes), [hidden]);
  return useQuery({ queryKey: ["routes"], queryFn: getRoutes, select });
}
export function useRoute(id: number | null) {
  const hidden = useHiddenIds("attachment");
  const select = useCallback(
    (route: RouteDetail) => (hidden.size ? { ...route, attachments: route.attachments.filter((a) => !hidden.has(a.id)) } : route),
    [hidden],
  );
  return useQuery({ queryKey: ["routes", id], queryFn: () => getRoute(id as number), enabled: id != null, select });
}
/** Per-day forecast for a route. `enabled` is the caller's weather_enabled
 * check, so nothing is requested while the admin toggle is off (the endpoint
 * 404s then anyway). Half an hour of staleTime: a daily forecast does not move
 * faster than that, and it keeps day-card re-renders off the network. */
export function useRouteWeather(routeId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["routes", routeId, "weather"],
    queryFn: () => getRouteWeather(routeId as number),
    enabled: routeId != null && enabled,
    staleTime: 30 * 60 * 1000,
  });
}
export function useCreateRoute() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (b: RouteCreate) => createRoute(b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["routes"] }) });
}
export interface RoutePlan {
  route: RouteCreate;         // name/dates/team; round_trip is derived below
  start: RouteNodeCreate;     // required start place (role: "start")
  end: RouteNodeCreate | null; // custom end place (role: "end"); null ⇒ round trip
}

// Create a route together with its start (and end) in one call. The route is
// created with round_trip off, the start node is added, then either the end
// node is added, or round_trip is switched on so the backend mirrors the start
// as the end.
export function useCreateRoutePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ route, start, end }: RoutePlan): Promise<RouteDetail> => {
      const created = await createRoute({ ...route, round_trip: false });
      try {
        await addNode(created.id, start);
        if (end) return await addNode(created.id, end);
        return await updateRoute(created.id, { round_trip: true });
      } catch (err) {
        // Don't leave a half-built route behind; best-effort, then surface the original error.
        try { await deleteRoute(created.id); } catch { /* rollback is best-effort */ }
        throw err;
      }
    },
    onSuccess: (r) => { qc.setQueryData(["routes", r.id], r); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["routes"] }),
  });
}
export interface RouteEditPlan {
  id: number;
  route: RouteUpdate;            // name/dates/team; round_trip is passed separately
  roundTrip: boolean;
  start: RouteNodeCreate | null; // new start location if the user re-picked it
  end: RouteNodeCreate | null;   // new end location if re-picked (round trip off)
  startNodeId: number | null;    // existing start node id, or null if none yet
  endNodeId: number | null;      // existing end node id, or null if none yet
}

// A relocation update carries only the location subset of RouteNodeUpdate.
function locationBody(sel: RouteNodeCreate): RouteNodeUpdate {
  return sel.poi_id != null ? { poi_id: sel.poi_id } : { name: sel.name, lat: sel.lat, lng: sel.lng };
}

// Save an edited route: patch metadata + round trip, then relocate (or add) the
// start and end. Mirrors useCreateRoutePlan; the backend re-syncs a round-trip end.
export function useUpdateRoutePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, route, roundTrip, start, end, startNodeId, endNodeId }: RouteEditPlan): Promise<RouteDetail> => {
      let detail = await updateRoute(id, { ...route, round_trip: roundTrip });
      if (start) {
        detail = startNodeId != null
          ? await updateNode(id, startNodeId, locationBody(start))
          : await addNode(id, { ...start, role: "start" });
      }
      if (!roundTrip && end) {
        detail = endNodeId != null
          ? await updateNode(id, endNodeId, locationBody(end))
          : await addNode(id, { ...end, role: "end" });
      }
      return detail;
    },
    onSuccess: (r) => { qc.setQueryData(["routes", r.id], r); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["routes"] }),
  });
}
/** Says that a change to a route failed, here and not where it was asked for:
 * the row can be gone by the time the answer comes. */
function useRouteChangeFailed(routeId: number) {
  const qc = useQueryClient();
  const { notify } = useToast();
  return (what: string, e: unknown) => {
    notify(`Couldn't ${what}${because(e)}`, "error", { durationMs: ERROR_MS });
    // What it was about is gone, so the route on screen is out of date.
    if (e instanceof ApiError && (e.status === 400 || e.status === 404)) void qc.invalidateQueries({ queryKey: ["routes", routeId] });
  };
}
function useNodeMutation<T>(routeId: number, fn: (v: T) => Promise<RouteDetail>, what: (v: T) => string, beforeRedraw?: (r: RouteDetail) => void) {
  const qc = useQueryClient();
  const failed = useRouteChangeFailed(routeId);
  return useMutation({ mutationFn: fn,
    onError: (e, v) => failed(what(v), e),
    onSuccess: (r) => { beforeRedraw?.(r); qc.setQueryData(["routes", r.id], r); qc.invalidateQueries({ queryKey: ["routes"] }); } });
}
export function useAddNode(routeId: number) {
  const qc = useQueryClient();
  return useNodeMutation(routeId, (body: RouteNodeCreate) => addNode(routeId, body), (body) => `add the ${body.kind}`, (after) => {
    if (!inputMark().keyboard) return;
    const known = new Set(qc.getQueryData<RouteDetail>(["routes", after.id])?.nodes.map((n) => n.id));
    const added = after.nodes.find((n) => n.role == null && !known.has(n.id));
    const opener = document.activeElement;
    // "Add stay", and both buttons of an empty route, go away once there is
    // one. A button that stays keeps the focus.
    if (added) moveFocus(() => (opener !== document.body && opener?.isConnected ? [] : byFocusId(`stop:${added.id}`)), { leaving: opener, waitMs: REDRAW_MS });
  });
}
export function useUpdateNode(routeId: number) {
  return useNodeMutation(routeId, ({ nodeId, body }: { nodeId: number; body: RouteNodeUpdate }) => updateNode(routeId, nodeId, body), () => "change the stop");
}
export function useUploadRouteAttachment(routeId: number) {
  const failed = useRouteChangeFailed(routeId);
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ file, nodeId }: { file: File; nodeId?: number }) => uploadRouteAttachment(routeId, file, nodeId),
    onError: (e, { file }) => failed(`add ${file.name}`, e),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["routes", routeId] }) });
}
