import { useEffect, useRef } from "react";

// Pixels a wheel line stands for, for browsers that report lines instead.
const LINE_HEIGHT = 16;

// `scrollWidth` and `clientWidth` come back rounded while the real scroll range
// is fractional, so a row scrolled to its end can read a pixel short of it.
// Without this slack the row would keep swallowing the wheel there and whatever
// sits behind it would never scroll again.
const EDGE_SLACK = 1;

/**
 * Lets a vertical mouse wheel scroll a horizontal row sideways.
 *
 * A desktop mouse only has a vertical wheel, and these rows hide their
 * scrollbar with `.no-scrollbar`, so without this there is no way to reach
 * what sits past the right edge: the wheel scrolls the panel behind the row
 * instead.
 *
 * Attach the returned ref to the scrolling element. The listener is added by
 * hand rather than through `onWheel` because React registers wheel listeners
 * as passive, which can't call `preventDefault`.
 */
export function useHorizontalWheel<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Pinch-zoom and a trackpad swipe that already means sideways are the
      // browser's to handle.
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      // Firefox reports lines and pages; turn both into pixels.
      const unit = e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? el.clientWidth : 1;
      const delta = e.deltaY * unit;
      // At either end the row has nothing left to give, so let the event
      // through and the panel behind it keeps scrolling as it did.
      if (delta < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= max - EDGE_SLACK) return;
      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + delta));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  return ref;
}
