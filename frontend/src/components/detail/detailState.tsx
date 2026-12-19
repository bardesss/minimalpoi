import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { DetailPosition } from "./useDetailPosition";

/* Turning a phone swaps the sheet, the sidebar and the panel for each other,
 * and everything inside them is built anew. What somebody is in the middle of
 * (a review, an open question) is therefore kept above them. */

interface Memory {
  position: DetailPosition | null;
}
interface Held {
  placeId: number | null;
  values: Record<string, unknown>;
  /** Written while the old layout goes and read by the new one, so not state. */
  memory: Memory;
}
type SetHeld = (change: (held: Held) => Held) => void;

const nothingHeld = (placeId: number | null): Held => ({ placeId, values: {}, memory: { position: null } });

/** What is kept for one place. Another place, or none, starts empty. */
function useHeld(placeId: number | null): [Held, SetHeld] {
  const [held, setHeld] = useState<Held>(() => nothingHeld(placeId));
  if (held.placeId === placeId) return [held, setHeld];
  const empty = nothingHeld(placeId);
  setHeld(empty);
  return [empty, setHeld];
}

const HeldContext = createContext<[Held, SetHeld] | null>(null);

/** Keeps the state of the details while `placeId` is open, however they are shown. */
export function KeepDetailState({ placeId, children }: { placeId: number | null; children: ReactNode }) {
  const [held, setHeld] = useHeld(placeId);
  return <HeldContext value={[held, setHeld]}>{children}</HeldContext>;
}

/** `useState` for something in the details of a place that has to survive a
 * turn. Without a `KeepDetailState` above it, it lives as long as the component. */
export function useDetailState<T>(placeId: number, name: string, initial: T): [T, (value: T) => void] {
  const own = useHeld(placeId);
  const [held, setHeld] = useContext(HeldContext) ?? own;
  const set = useCallback((value: T) => {
    // An answer that comes in after the place was closed changes nothing.
    setHeld((now) => (now.placeId === placeId ? { ...now, values: { ...now.values, [name]: value } } : now));
  }, [setHeld, placeId, name]);
  const mine = held.placeId === placeId && name in held.values;
  return [mine ? (held.values[name] as T) : initial, set];
}

/** The part that is kept without drawing anything again. A new one for every
 * place that is opened. */
export function useDetailMemory(placeId: number): Memory {
  const own = useHeld(placeId);
  return (useContext(HeldContext) ?? own)[0].memory;
}
