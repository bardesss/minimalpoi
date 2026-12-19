import { useCallback, useSyncExternalStore } from "react";

const hasMatchMedia = () => typeof window !== "undefined" && typeof window.matchMedia === "function";

/** What to call when a query changes, behind one browser listener per query. The
 * browser lets React render between two listeners, and then a child could be at
 * the new width while its parent still passes it what belongs to the old one. */
const watched = new Map<string, { callbacks: Set<() => void>; stop: () => void }>();

function watch(query: string, onChange: () => void): () => void {
  if (!hasMatchMedia()) return () => {};
  let entry = watched.get(query);
  if (!entry) {
    const callbacks = new Set<() => void>();
    const mql = window.matchMedia(query);
    const notify = () => callbacks.forEach((fn) => fn());
    mql.addEventListener("change", notify);
    entry = { callbacks, stop: () => mql.removeEventListener("change", notify) };
    watched.set(query, entry);
  }
  const { callbacks, stop } = entry;
  callbacks.add(onChange);
  return () => {
    callbacks.delete(onChange);
    if (callbacks.size > 0) return;
    stop();
    watched.delete(query);
  };
}

/**
 * Subscribe to a CSS media query. SSR/test-safe: when `matchMedia` is
 * unavailable (jsdom), it resolves to `false` so the desktop layout renders.
 * Every render reads the answer as it is now, so two queries never disagree.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => watch(query, onChange), [query]);
  return useSyncExternalStore(subscribe, () => hasMatchMedia() && window.matchMedia(query).matches, () => false);
}

/** True on phone-sized viewports (≤768px). */
export function useIsMobile(): boolean {
  return useMediaQuery("(max-width: 768px)");
}

/** True for touch/coarse pointers (finger-driven, imprecise) — e.g. a wide-viewport
 * touch tablet that wouldn't otherwise match `useIsMobile`'s width breakpoint. */
export function useIsCoarsePointer(): boolean {
  return useMediaQuery("(pointer: coarse)");
}

/** True for desktop widths too narrow for the overlay detail panel beside the
 * sidebar (769–1279px); the detail then replaces the list inside the sidebar. */
export function useIsNarrowDesktop(): boolean {
  return useMediaQuery("(min-width: 769px) and (max-width: 1279px)");
}
