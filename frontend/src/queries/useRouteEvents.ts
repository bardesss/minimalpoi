import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { RouteDetail } from "../types/api";
import { clientId } from "../lib/clientId";

interface RouteEventEnvelope {
  /** "files" says only that the files changed. They are private to the team, so
   * the viewer's own fetch gets what they may see. */
  type: "update" | "deleted" | "files";
  client_id: string | null;
  route: RouteDetail | null;
}

function applyUpdate(qc: QueryClient, routeId: number, incoming: RouteDetail) {
  qc.setQueryData<RouteDetail>(["routes", routeId], (prev) =>
    // Preserve the viewer's own can_edit/attachments. With no prior cache entry
    // (an update racing ahead of the initial REST fetch), don't trust the
    // broadcast's can_edit — it's the mutating editor's — nor its empty
    // attachments; force safe defaults until the refetch below settles the truth.
    prev
      ? { ...incoming, can_edit: prev.can_edit, attachments: prev.attachments, share: prev.share }
      : { ...incoming, can_edit: false, attachments: [] },
  );
  qc.invalidateQueries({ queryKey: ["routes"] });
}

/** Subscribe to live updates for `routeId` while its detail is open. One-way
 * push; mutations still go through REST. Preserves the viewer's own can_edit /
 * attachments, suppresses self-echo, and holds updates back while `suspended`. */
export function useRouteEvents(
  routeId: number | null,
  opts: { suspended?: boolean; onDeleted?: () => void } = {},
): void {
  const qc = useQueryClient();
  const suspended = opts.suspended ?? false;
  const suspendedRef = useRef(suspended);
  // The route that changed while suspended. Keeping its id means a flush can
  // never land under a different ["routes", id] key — even if `suspended`
  // lifts and `routeId` changes in the same commit (effect-order independent).
  const changedRef = useRef<number | null>(null);
  const onDeletedRef = useRef(opts.onDeleted);
  onDeletedRef.current = opts.onDeleted;

  // Track suspension and fetch what was missed when it lifts.
  useEffect(() => {
    suspendedRef.current = suspended;
    if (changedRef.current !== routeId) {
      changedRef.current = null;                // a route we left — drop it
    } else if (!suspended && routeId != null) {
      // The payload that came in predates whatever the user just saved; applying
      // it would visibly revert their edit. Fetch the truth instead.
      changedRef.current = null;
      qc.invalidateQueries({ queryKey: ["routes", routeId] });
    }
  }, [suspended, qc, routeId]);

  useEffect(() => {
    if (routeId == null) return;
    const es = new EventSource(`/api/routes/${routeId}/events`, { withCredentials: true });

    es.onopen = () => {
      qc.invalidateQueries({ queryKey: ["routes", routeId] }); // reconcile on every open, incl. the first
    };
    es.onmessage = (e) => {
      let msg: RouteEventEnvelope;
      try {
        msg = JSON.parse(e.data) as RouteEventEnvelope;
      } catch {
        return;
      }
      if (msg.client_id && msg.client_id === clientId) return; // self-echo
      if (msg.type === "deleted") {
        changedRef.current = null;              // don't let a held-back update resurrect it
        qc.removeQueries({ queryKey: ["routes", routeId] });
        qc.invalidateQueries({ queryKey: ["routes"] });
        onDeletedRef.current?.();
        return;
      }
      if (msg.type !== "files" && !(msg.type === "update" && msg.route)) return;
      if (suspendedRef.current) changedRef.current = routeId;
      else if (msg.route) applyUpdate(qc, routeId, msg.route);
      else void qc.invalidateQueries({ queryKey: ["routes", routeId], exact: true });
    };

    return () => es.close();
  }, [routeId, qc]);
}
