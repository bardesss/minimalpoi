import { useSyncExternalStore } from "react";

/* Deletes that can still be undone. The item is hidden at once; the server is
 * only asked when the undo toast goes away. Until then nothing is lost: ids,
 * other people's reviews and files on disk could not be rebuilt afterwards. */

export type DeleteKind = "poi" | "route" | "attachment";

interface PendingDelete {
  kind: DeleteKind;
  id: number;
  /** Asks the server and updates the caches. Reports its own errors, so never rejects. */
  send: () => Promise<void>;
  /** The decision was made elsewhere: take the toast away. */
  onClosed: () => void;
  sending?: Promise<void>;
}

const NONE: ReadonlySet<number> = new Set();
const pending = new Set<PendingDelete>();
const listeners = new Set<() => void>();
// One set per kind, replaced only on a change, so React can compare by identity.
let hidden: Partial<Record<DeleteKind, ReadonlySet<number>>> = {};

function publish() {
  const next: Partial<Record<DeleteKind, Set<number>>> = {};
  for (const p of pending) (next[p.kind] ??= new Set()).add(p.id);
  hidden = next;
  for (const notify of listeners) notify();
}

function remove(entry: PendingDelete) {
  if (pending.delete(entry)) publish();
}

function commit(entry: PendingDelete): Promise<void> {
  if (!pending.has(entry)) return Promise.resolve();
  // Hidden until the answer is in the cache, or the item would flash back.
  entry.sending ??= entry.send().finally(() => remove(entry));
  return entry.sending;
}

export function scheduleDelete(entry: Omit<PendingDelete, "sending">): { undo: () => void; commit: () => Promise<void> } {
  const own: PendingDelete = { ...entry };
  pending.add(own);
  publish();
  return {
    undo: () => { if (!own.sending) remove(own); },
    commit: () => commit(own),
  };
}

/** Sends every pending delete now (or only those that match), and waits for the
 * ones already on their way. */
export async function flushDeletes(match: (entry: { kind: DeleteKind; id: number }) => boolean = () => true): Promise<void> {
  await Promise.all([...pending].filter(match).map((entry) => {
    entry.onClosed();
    return commit(entry);
  }));
}

/** Forgets every delete not sent yet: the session that asked for them is gone,
 * and the next one may be somebody else's. */
export function dropDeletes(): void {
  for (const entry of [...pending]) {
    if (entry.sending) continue;
    entry.onClosed();
    remove(entry);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The same as `useHiddenIds`, outside a component. */
export const hiddenIds = (kind: DeleteKind): ReadonlySet<number> => hidden[kind] ?? NONE;

/** The items of this kind that are waiting to be deleted. Stable between changes. */
export function useHiddenIds(kind: DeleteKind): ReadonlySet<number> {
  return useSyncExternalStore(subscribe, () => hiddenIds(kind));
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flushDeletes(); });
}
