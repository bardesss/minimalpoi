import { inputMark, nothingSince } from "./inputMark";

/* Where the focus goes when the element that has it goes away. Without this the
 * browser drops it, and a keyboard user starts at the top of the page again.
 *
 * Elements that can take it carry `data-focus-id`: "poi:3", "route:5",
 * "attachment:2" and "stop:9" for an item, "itinerary" for a route's stops,
 * "list" for the list of the screen or the button that brings that list back,
 * "settings:teams" for a section in the settings and "settings-back" for the way
 * back to them, "add-place" for the button on the map and "collapse" for the one that hides
 * the sidebar. */

type Candidate = Element | null | undefined;

/** Opening the on-screen keyboard over the page is worse than no focus. */
const typingOpensKeyboard = () => window.matchMedia("(max-width: 768px)").matches || window.matchMedia("(pointer: coarse)").matches;

const TYPING = 'textarea, input:not([type="file"], [type="checkbox"], [type="radio"], [type="color"])';

function take(el: Candidate): boolean {
  if (!(el instanceof HTMLElement) || !el.isConnected || el.closest("[inert]")) return false;
  if (el.matches(TYPING) && typingOpensKeyboard()) return false;
  el.focus();
  // A disabled or hidden element does not take it.
  return document.activeElement === el;
}

/** The elements with this id. A row that cannot take the focus itself gives its
 * menu, or else its first link or button. */
export function byFocusId(id: string): Candidate[] {
  return [...document.querySelectorAll(`[data-focus-id="${id}"]`)].map((el) => (
    el.matches("a[href], button, [tabindex]") ? el : el.querySelector('[aria-haspopup="menu"]') ?? el.querySelector("a[href], button")
  ));
}

/** Nothing has the focus, or only a button that got disabled (Chrome takes it
 * away a moment later) or something in `leaving`, which is about to go. */
function isFree(leaving: Candidate): boolean {
  const now = document.activeElement;
  return now == null || now === document.body || now.matches(":disabled") || leaving?.contains(now) === true;
}

/** For `waitMs`: an answer from the server still has to be drawn. */
export const REDRAW_MS = 1000;

/** The next attempt of every move that has not finished. */
const waiting = new Set<ReturnType<typeof setTimeout>>();

/** Gives the focus to the first candidate that takes it, after the page has been
 * updated. Does nothing when the user has put it somewhere else, or pressed
 * anything since. `waitMs` is how long the first candidate may take to be there. */
export function moveFocus(candidates: () => Candidate[], { leaving, waitMs = 0 }: { leaving?: Candidate; waitMs?: number } = {}): void {
  const mark = inputMark();
  const until = Date.now() + waitMs;
  const tryIn = (ms: number) => {
    const timer = setTimeout(() => { waiting.delete(timer); attempt(); }, ms);
    waiting.add(timer);
  };
  const attempt = () => {
    if (!nothingSince(mark) || !isFree(leaving)) return;
    const [best, ...rest] = candidates();
    if (take(best)) return;
    if (Date.now() < until) tryIn(30);
    else rest.some(take);
  };
  tryIn(0);
}

/** Forgets every move that has not finished. For the tests: an attempt after the
 * last test of a file would find no `document`. */
export function dropMoves(): void {
  waiting.forEach(clearTimeout);
  waiting.clear();
}

/** Gives the focus to the first of these items that is on screen, or else to the
 * itinerary or the list they belong to. */
export function moveFocusTo(ids: string[], options?: Parameters<typeof moveFocus>[1]): void {
  moveFocus(() => {
    const items = ids.map((id) => byFocusId(id)[0]);
    return [...items, ...byFocusId("itinerary"), ...byFocusId("list")];
  }, options);
}

/** After Retry, which goes away while the list loads: to the list, or in a
 * dialog to the name of the open section or else its first button. */
export function moveFocusFromRetry(pressed: Element): void {
  const dialog = pressed.closest('[role="dialog"]');
  moveFocus(
    () => (dialog ? [dialog.querySelector('nav:not([inert]) [aria-current="true"]') ?? dialog.querySelector("button")] : byFocusId("list")),
    { leaving: pressed, waitMs: REDRAW_MS },
  );
}
