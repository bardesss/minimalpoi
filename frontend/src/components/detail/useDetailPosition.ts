import { useEffect, useLayoutEffect, type RefObject } from "react";
import { useDetailMemory } from "./detailState";

/** Where somebody was in the details of a place. */
export interface DetailPosition {
  /** The control with the focus: its name, and which one of that name. */
  control: { name: string; nth: number; caret: [number, number] | null } | null;
  /** That control was in view, not scrolled away from. */
  inView: boolean;
  /** The section at the top of the view; null is the very top. The layouts
   * differ in length, so a number of pixels would be somewhere else. */
  section: string | null;
}

/** "Close" and "Back to list" do the same, so they count as one. */
function nameOf(el: Element): string {
  if (el.closest('[data-focus-id="list"]')) return "list";
  return `${el.tagName} ${el.getAttribute("aria-label") ?? el.getAttribute("placeholder") ?? el.textContent}`;
}

const named = (root: Element, name: string) =>
  [...root.querySelectorAll<HTMLElement>("a[href], button, input, textarea, [tabindex]")].filter((el) => nameOf(el) === name);

function controlWithFocus(root: Element): DetailPosition["control"] {
  let el = document.activeElement;
  // A menu closes on a turn; its button is still there.
  el = el?.closest('[role="menu"]')?.parentElement?.querySelector('[aria-haspopup="menu"]') ?? el;
  if (!el || !root.contains(el)) return null;
  const name = nameOf(el);
  const nth = named(root, name).findIndex((other) => other === el);
  if (nth < 0) return null;
  return { name, nth, caret: el instanceof HTMLTextAreaElement ? [el.selectionStart, el.selectionEnd] : null };
}

function isInView(scroller: Element, el: Element | null): boolean {
  if (!el || !scroller.contains(el)) return false;
  const view = scroller.getBoundingClientRect();
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > view.top && top < view.bottom;
}

function sectionAtTop(scroller: Element): string | null {
  if (scroller.scrollTop <= 0) return null;
  const { top } = scroller.getBoundingClientRect();
  // A few pixels of a section left at the edge do not count.
  const first = [...scroller.querySelectorAll<HTMLElement>("[data-detail-section]")].find((s) => s.getBoundingClientRect().bottom > top + 8);
  return first?.dataset.detailSection ?? null;
}

/**
 * Turning a phone swaps one layout of the details for another. This gives the
 * focus back to the same control and scrolls to where the old layout was. A
 * newly opened place starts at the top. Call it after `useDialog`, which puts
 * the focus on the first control. `rootRef` holds all controls, `scrollerRef`
 * scrolls.
 */
export function useDetailPosition(rootRef: RefObject<HTMLElement | null>, scrollerRef: RefObject<HTMLElement | null>, placeId: number): void {
  const memory = useDetailMemory(placeId);

  // Layout effects are cleaned up while the old elements are still on the page.
  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      if (root) memory.position = { inView: false, section: null, ...memory.position, control: controlWithFocus(root) };
    };
  }, [memory, rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    const scroller = scrollerRef.current;
    if (!root || !scroller) return;

    const { control, inView, section } = memory.position ?? { control: null, inView: false, section: null };
    const target = control && named(root, control.name)[control.nth];
    if (target) {
      target.focus({ preventScroll: true });
      if (control.caret && target instanceof HTMLTextAreaElement) target.setSelectionRange(...control.caret);
    }
    function scrollBack(scroller: HTMLElement): number {
      scroller.scrollTop = 0;
      const view = scroller.getBoundingClientRect();
      if (target && inView && scroller.contains(target)) {
        const box = target.getBoundingClientRect();
        scroller.scrollTop = box.top - view.top - (view.height - box.height) / 2;
      } else if (section) {
        const start = scroller.querySelector(`[data-detail-section="${section}"]`);
        if (start) scroller.scrollTop = start.getBoundingClientRect().top - view.top;
      }
      return scroller.scrollTop;
    }

    // Only what the user does counts. A turn scrolls too: the old layout gets
    // another size before it goes, and the new one may have nothing to scroll.
    const width = window.innerWidth;
    let restored = scrollBack(scroller);
    let moved = false;
    function onScroll() {
      if (!scroller || window.innerWidth !== width) return;
      if (!moved && Math.abs(scroller.scrollTop - restored) < 1) return;
      moved = true;
      memory.position = { control: null, inView: isInView(scroller, document.activeElement), section: sectionAtTop(scroller) };
    }
    function onFocus(e: FocusEvent) {
      if (!scroller) return;
      moved = true;
      memory.position = { control: null, section: null, ...memory.position, inView: isInView(scroller, e.target as Element) };
    }
    // The sheet can get its final height some time after the turn.
    const resized = new ResizeObserver(() => { if (!moved) restored = scrollBack(scroller); });
    resized.observe(scroller);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("focusin", onFocus);
    return () => {
      resized.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      root.removeEventListener("focusin", onFocus);
    };
  }, [memory, rootRef, scrollerRef]);
}
