// frontend/src/lib/useToday.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useToday } from "./useToday";

describe("useToday", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the local calendar date", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 14, 0, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-08");
  });

  it("rolls over when local midnight passes while mounted", () => {
    // A route left open across midnight must stop calling yesterday "today".
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59, 30));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-08");

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe("2026-12-09");
  });

  it("keeps rolling over on each following midnight", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59, 30));
    const { result } = renderHook(() => useToday());

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe("2026-12-09");

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe("2026-12-10");
  });

  it("gives every caller the same value, so separate consumers cannot disagree", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59, 30));
    const a = renderHook(() => useToday());
    const b = renderHook(() => useToday());
    expect(a.result.current).toBe(b.result.current);

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(a.result.current).toBe("2026-12-09");
    expect(b.result.current).toBe("2026-12-09");
  });

  it("re-reads the date when the tab becomes visible again", () => {
    // The common case is a closed laptop, where the midnight timer never fires.
    // Coming back to a visible tab has to correct the date on its own.
    vi.setSystemTime(new Date(2026, 11, 8, 23, 0, 0));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-08");

    vi.setSystemTime(new Date(2026, 11, 9, 9, 0, 0));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe("2026-12-09");
  });

  it("clears its timer on unmount", () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59, 30));
    const { unmount } = renderHook(() => useToday());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
