import { useCallback } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import type { Poi, RouteDetail, RouteNode, RouteSummary } from "../types/api";
import { ApiError } from "../api/client";
import { deletePoi } from "../api/pois";
import { addNode, deleteNode, deleteRoute, deleteRouteAttachment, getRoute, updateNode } from "../api/routes";
import { useToast } from "../components/Toast";
import { inputMark, stillAtKeyboard } from "../lib/inputMark";
import { byFocusId, moveFocusTo, REDRAW_MS } from "../lib/moveFocus";
import { flushDeletes, hiddenIds, scheduleDelete } from "../lib/pendingDeletes";
import { addedStop } from "../lib/routeDays";
import { describeRemoval, nodeToCreate, restorePosition } from "../lib/stopUndo";

/** How long a deletion can be taken back. */
const UNDO_MS = 8000;

export type DeleteTarget =
  | { kind: "poi"; id: number; name: string }
  | { kind: "route"; id: number; name: string }
  | { kind: "attachment"; id: number; name: string; routeId: number };

const because = (e: unknown) => (e instanceof ApiError ? `: ${e.message}` : ". Check your connection and try again.");

/** Takes an item out of a cached list. A fetch that started before the delete
 * could bring it back, so that one is stopped and repeated. */
async function dropFrom<T>(qc: QueryClient, queryKey: QueryKey, drop: (old: T) => T) {
  const fetching = qc.isFetching({ queryKey, exact: true }) > 0;
  await qc.cancelQueries({ queryKey, exact: true });
  qc.setQueryData<T>(queryKey, (old) => (old === undefined ? old : drop(old)));
  if (fetching) void qc.invalidateQueries({ queryKey, exact: true });
}

function request(target: DeleteTarget, knownFiles?: number[]): Promise<void> {
  switch (target.kind) {
    case "poi": return deletePoi(target.id);
    case "route": return deleteRoute(target.id, knownFiles);
    case "attachment": return deleteRouteAttachment(target.routeId, target.id);
  }
}

async function forget(qc: QueryClient, target: DeleteTarget) {
  switch (target.kind) {
    case "poi":
      await dropFrom<Poi[]>(qc, ["pois"], (old) => old.filter((p) => p.id !== target.id));
      // Stops that linked to it are plain points now.
      void qc.invalidateQueries({ queryKey: ["routes"] });
      return;
    case "route":
      await dropFrom<RouteSummary[]>(qc, ["routes"], (old) => old.filter((r) => r.id !== target.id));
      qc.removeQueries({ queryKey: ["routes", target.id] });
      return;
    case "attachment":
      await dropFrom<RouteDetail>(qc, ["routes", target.routeId], (old) => ({ ...old, attachments: old.attachments.filter((a) => a.id !== target.id) }));
  }
}

/** Deletes a place, a route or a file, with a few seconds to take it back. */
export function useDeleteWithUndo(): (target: DeleteTarget) => void {
  const qc = useQueryClient();
  const { notify, dismiss } = useToast();
  return useCallback((target) => {
    const pressed = inputMark();
    // As they are now: a file that comes in while this can be undone is not one
    // the user agreed to lose.
    const knownFiles = target.kind === "route"
      ? qc.getQueryData<RouteDetail>(["routes", target.id])?.attachments.map((a) => a.id)
      : undefined;
    const scheduled = scheduleDelete({
      kind: target.kind,
      id: target.id,
      send: async () => {
        try {
          await request(target, knownFiles);
        } catch (e) {
          // A 404 means somebody else deleted it first, which is fine.
          if (!(e instanceof ApiError && e.status === 404)) {
            notify(`Couldn't delete ${target.name}${because(e)}`, "error", { durationMs: UNDO_MS });
            return;
          }
        }
        await forget(qc, target);
      },
      onClosed: () => dismiss(toast),
    });
    const toast = notify(`Deleted ${target.name}`, "success", {
      action: {
        label: "Undo",
        onAction: () => {
          scheduled.undo();
          if (inputMark().keyboard) moveFocusTo([`${target.kind}:${target.id}`]);
        },
      },
      durationMs: UNDO_MS,
      onExpire: () => void scheduled.commit(),
      focusAfter: pressed,
    });
  }, [qc, notify, dismiss]);
}

/** Adds a removed stop again, as close to how it was as the route now allows.
 * Returns the id it has now. */
async function restoreStop(routeId: number, node: RouteNode, now: RouteDetail | undefined, store: (route: RouteDetail) => void, onNotRenamed: (name: string, e: unknown) => void): Promise<number | undefined> {
  const body = { ...nodeToCreate(node), position: restorePosition(now?.nodes ?? [], node) };
  let route: RouteDetail;
  try {
    route = await addNode(routeId, body);
  } catch (e) {
    // The place it links to is gone: put the point itself back.
    if (node.poi_id == null || !(e instanceof ApiError && e.status === 400)) throw e;
    route = await addNode(routeId, { ...body, poi_id: undefined, name: node.name, lat: node.lat, lng: node.lng });
  }
  store(route);
  // Adding a place takes the place's name, not the one this stop had.
  const added = addedStop(now, route);
  if (!added || added.name === node.name) return added?.id;
  try {
    store(await updateNode(routeId, added.id, { name: node.name }));
  } catch (e) {
    onNotRenamed(added.name, e);
  }
  return added.id;
}

// Rows being removed, so a second press does not ask again.
const removing = new Set<number>();

/** Removes a stop. Unlike the deletes above it goes at once, because the server
 * works out the dates and drives that change with it; Undo adds it again.
 *
 * Resolves to true when nothing was removed because the stop has a file the user
 * had not seen. The route is up to date by then: ask, and call this again. */
export function useRemoveStop(routeId: number): (node: RouteNode) => Promise<boolean> {
  const qc = useQueryClient();
  const { notify } = useToast();
  return useCallback(async (node) => {
    if (removing.has(node.id)) return false;
    removing.add(node.id);
    const pressed = inputMark();
    const key = ["routes", routeId];
    const store = (route: RouteDetail) => {
      qc.setQueryData(key, route);
      void qc.invalidateQueries({ queryKey: ["routes"] });
    };
    const filesOf = (route?: RouteDetail) => route?.attachments.filter((a) => a.node_id === node.id).map((a) => a.id) ?? [];
    // Read before anything is awaited: a file that comes in later is not one the
    // user agreed to lose.
    const known = filesOf(qc.getQueryData<RouteDetail>(key));
    try {
      // A file of this stop that can still be undone would go with the stop, and
      // its Undo would do nothing. So that delete is finished first.
      const hidden = hiddenIds("attachment");
      const own = new Set(known.filter((id) => hidden.has(id)));
      if (own.size > 0) await flushDeletes((entry) => entry.kind === "attachment" && own.has(entry.id));
      const before = qc.getQueryData<RouteDetail>(key);
      // It was refused, and said so: the stop has a file nobody agreed to lose.
      if (before?.attachments.some((a) => own.has(a.id))) return false;
      let after: RouteDetail;
      try {
        after = await deleteNode(routeId, node.id, known);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        // A fetch that is already running may be from before that file.
        await qc.cancelQueries({ queryKey: key, exact: true });
        const now = await qc.fetchQuery({ queryKey: key, queryFn: () => getRoute(routeId), staleTime: 0 });
        if (filesOf(now).some((id) => !known.includes(id))) return true;
        throw e;
      }
      store(after);
      // Without an Undo to go to, the focus would go with the row.
      const stops = before?.nodes.filter((n) => n.role == null) ?? [];
      const index = stops.findIndex((n) => n.id === node.id);
      const others = [...stops.slice(index + 1), ...stops.slice(0, Math.max(index, 0)).reverse()];
      const focusOthers = () => moveFocusTo(others.map((n) => `stop:${n.id}`), { leaving: byFocusId(`stop:${node.id}`)[0] });
      // Its files are gone from disk, so a stop that had any cannot come back whole.
      const hadFiles = filesOf(before).length > 0;
      const undo = async () => {
        const undone = inputMark();
        let id: number | undefined;
        try {
          id = await restoreStop(routeId, node, qc.getQueryData<RouteDetail>(key), store, (name, e) => {
            notify(`${name} is back, but couldn't be named ${node.name} again${because(e)}`, "error", { durationMs: UNDO_MS });
          });
        } catch (e) {
          notify(`Couldn't restore ${node.name}${because(e)}`, "error", { durationMs: UNDO_MS });
        }
        if (stillAtKeyboard(undone)) moveFocusTo(id == null ? [] : [`stop:${id}`], { waitMs: id == null ? 0 : REDRAW_MS });
      };
      if (hadFiles && stillAtKeyboard(pressed)) focusOthers();
      notify(describeRemoval(before, after, node), "success", {
        ...(hadFiles ? {} : { action: { label: "Undo", onAction: () => void undo() }, focusAfter: pressed }),
        durationMs: UNDO_MS,
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) void qc.invalidateQueries({ queryKey: key });
      else notify(`Couldn't remove ${node.name}${because(e)}`, "error", { durationMs: UNDO_MS });
    } finally {
      removing.delete(node.id);
    }
    return false;
  }, [qc, notify, routeId]);
}
