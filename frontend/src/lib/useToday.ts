import { useEffect, useState } from "react";
import { todayIso } from "./dayState";

/** Milliseconds from `now` until one second past the next local midnight. */
function msUntilNextDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return next.getTime() - now.getTime();
}

/** Today's local calendar date as ISO "YYYY-MM-DD", re-read when the date
 * actually changes.
 *
 * Every view that asks "is this day in the past" must share this. Freezing a
 * copy per component (`useState(todayIso)`) lets the day strip, the itinerary
 * and the map drift apart: whichever one happens to re-render after midnight
 * corrects itself while the others keep calling yesterday today.
 *
 * Two triggers, because neither is enough on its own. The timer covers a tab
 * left open; `visibilitychange` covers a machine that slept through midnight
 * and so never ran the timer. */
export function useToday(): string {
  const [today, setToday] = useState(todayIso);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const refresh = () => setToday(todayIso());

    const schedule = () => {
      timer = setTimeout(() => {
        refresh();
        schedule();
      }, msUntilNextDay(new Date()));
    };
    schedule();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return today;
}
