/** A day card currently on screen in the itinerary, in itinerary order. `top`
 * is the card's offset from the top of the scroll container, so it goes
 * negative once the card has scrolled past. */
export type VisibleDay = { key: string; top: number };

/** The day strip is sticky at the top of the scroll container, so this much of
 * it is always covered. */
export const DAY_STRIP_HEIGHT = 48;

/** How far down the scroll container a day has to come before it counts as
 * owning the view: just under the day strip. */
export const SPY_TOP_LINE = DAY_STRIP_HEIGHT + 8;

/**
 * Which day's chip to highlight, given the days on screen and whether the
 * itinerary has run out of scroll.
 *
 * `visible` must be in itinerary order and hold only the days on screen.
 * Returns null when there are none, which means "leave the highlight alone"
 * rather than "Overview".
 *
 * The at-bottom case is not a detail. Without it the topmost day of the last
 * screenful keeps the highlight however far the reader scrolls, because there
 * is no scrolling left to do, and every day below it on that screenful can
 * never be reached. Routes ending in quiet single-line days can strand several
 * chips that way.
 */
export function activeDayFromScroll(
  visible: VisibleDay[],
  atBottom: boolean,
  topLine: number = SPY_TOP_LINE,
): string | null {
  if (visible.length === 0) return null;
  // The reader has scrolled as far as the itinerary goes: the deepest day on
  // screen is the one they came down here for.
  if (atBottom) return visible[visible.length - 1].key;
  // Anywhere else: the day that owns the top of the view, which is the last one
  // to have crossed the reading line. The LAST rather than the first on screen,
  // so a day taller than the viewport keeps the highlight while its own card
  // top sits far above the line.
  let owner: VisibleDay | null = null;
  for (const day of visible) {
    if (day.top <= topLine) owner = day;
  }
  // Nothing has crossed the line yet — the top of the itinerary, where the
  // route's title block is still above day 1.
  return (owner ?? visible[0]).key;
}

/** Whether a scroll container is at (or within a few pixels of) its bottom.
 *
 * A container that cannot scroll at all is not at the bottom: nothing was
 * scrolled to get here, and treating it as bottomed out would hand the
 * highlight to the last day on screen for a route that simply fits. */
export function isScrolledToBottom(el: Element | null, slop = 8): boolean {
  if (!el) return false;
  if (el.scrollHeight <= el.clientHeight) return false;
  return el.scrollHeight - el.scrollTop - el.clientHeight <= slop;
}
