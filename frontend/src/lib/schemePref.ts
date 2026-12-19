import { useSyncExternalStore } from "react";
import { useMediaQuery } from "./useMediaQuery";

// Light or dark, per device like the other view preferences. "system" is the
// default and is stored as nothing at all. The choice is a `data-scheme`
// attribute on <html>, which index.css turns into a color-scheme. On load the
// script in index.html sets it, before the first paint.
export type SchemePref = "system" | "light" | "dark";

export const SCHEME_KEY = "minimalpoi.scheme";

export function readSchemePref(): SchemePref {
  try {
    const v = localStorage.getItem(SCHEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

// Kept here as well, so a choice holds for this visit when it cannot be stored.
let current = readSchemePref();
const listeners = new Set<() => void>();

function apply(pref: SchemePref): void {
  current = pref;
  if (pref === "system") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = pref;
  listeners.forEach((fn) => fn());
}

// A choice made in another tab. The key is null when all storage was cleared.
window.addEventListener("storage", (e) => {
  if (e.key === SCHEME_KEY || e.key === null) apply(readSchemePref());
});

export function writeSchemePref(pref: SchemePref): void {
  try {
    if (pref === "system") localStorage.removeItem(SCHEME_KEY);
    else localStorage.setItem(SCHEME_KEY, pref);
  } catch {
    /* private mode / storage disabled — preference just won't persist */
  }
  apply(pref);
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

export function useSchemePref(): SchemePref {
  return useSyncExternalStore(subscribe, () => current);
}

/** Whether the page is dark now. Styles do not need this, as the tokens follow
 * by themselves. It is for what cannot read them, such as the basemap. */
export function useIsDark(): boolean {
  const pref = useSchemePref();
  const system = useMediaQuery("(prefers-color-scheme: dark)");
  return pref === "system" ? system : pref === "dark";
}
