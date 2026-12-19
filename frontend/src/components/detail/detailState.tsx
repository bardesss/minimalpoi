import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

/* Turning a phone swaps the sheet, the sidebar and the panel for each other,
 * and everything inside them is built anew. What somebody is in the middle of
 * (a review, an open question) is therefore kept above them. */

interface Held {
  placeId: number | null;
  values: Record<string, unknown>;
}
type SetHeld = (change: (held: Held) => Held) => void;

/** What is kept for one place. Another place, or none, starts empty. */
function useHeld(placeId: number | null): [Held, SetHeld] {
  const [held, setHeld] = useState<Held>({ placeId, values: {} });
  if (held.placeId === placeId) return [held, setHeld];
  const empty = { placeId, values: {} };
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
    setHeld((now) => (now.placeId === placeId ? { placeId, values: { ...now.values, [name]: value } } : now));
  }, [setHeld, placeId, name]);
  const mine = held.placeId === placeId && name in held.values;
  return [mine ? (held.values[name] as T) : initial, set];
}
