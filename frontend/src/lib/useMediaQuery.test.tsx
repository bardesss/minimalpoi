import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook } from "@testing-library/react";
import { stubMediaQueries } from "../test/utils";
import { useIsMobile, useIsNarrowDesktop } from "./useMediaQuery";

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe("breakpoint hooks", () => {
  it("useIsNarrowDesktop matches the 769–1279px query only", () => {
    restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    expect(renderHook(() => useIsNarrowDesktop()).result.current).toBe(true);
    expect(renderHook(() => useIsMobile()).result.current).toBe(false);
  });
  it("defaults to false under the jsdom stub", () => {
    expect(renderHook(() => useIsNarrowDesktop()).result.current).toBe(false);
  });
  describe("when the width changes", () => {
    let phone: boolean;
    let listeners: Set<() => void>;
    beforeEach(() => {
      phone = true;
      listeners = new Set();
      const spy = vi.spyOn(window, "matchMedia").mockImplementation((media) => ({
        get matches() { return media === "(max-width: 768px)" ? phone : !phone; },
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      }) as unknown as MediaQueryList);
      restore = () => spy.mockRestore();
    });
    /** As in a browser, which lets React render after each listener. */
    function turn() {
      phone = !phone;
      for (const fn of [...listeners]) act(() => fn());
    }

    it("never shows two queries at two different widths", () => {
      const seen = new Set<string>();
      renderHook(() => { seen.add(`${useIsMobile()} ${useIsNarrowDesktop()}`); });
      turn();
      expect([...seen]).toEqual(["true false", "false true"]);
    });

    // A child at the new width with the old props opened a place's detail twice,
    // and the history entry of the first one closed it.
    it("never shows a child at another width than its parent", () => {
      const seen = new Set<string>();
      function Child({ parent }: { parent: boolean }) {
        seen.add(`${parent} ${useIsMobile()}`);
        return null;
      }
      const Parent = () => <Child parent={useIsMobile()} />;
      const { unmount } = render(<Parent />);
      turn();
      turn();
      expect([...seen]).toEqual(["true true", "false false"]);
      unmount();
      expect(listeners.size).toBe(0);
    });
  });
});
