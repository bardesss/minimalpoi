import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import html from "../../index.html?raw";
import { stubMediaQueries } from "../test/utils";
import { SCHEME_KEY, readSchemePref, useIsDark, useSchemePref, writeSchemePref } from "./schemePref";

const root = document.documentElement;
const blockStorage = () => vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });

afterEach(() => {
  vi.restoreAllMocks();
  act(() => writeSchemePref("system"));
  localStorage.clear();
});

describe("the scheme preference", () => {
  it("follows the system until a scheme is chosen", () => {
    expect(readSchemePref()).toBe("system");
    localStorage.setItem(SCHEME_KEY, "purple");
    expect(readSchemePref()).toBe("system");
  });

  it("follows the system when storage is blocked", () => {
    blockStorage();
    expect(readSchemePref()).toBe("system");
  });

  it("keeps the choice and puts it on the page", () => {
    writeSchemePref("dark");
    expect(readSchemePref()).toBe("dark");
    expect(root.dataset.scheme).toBe("dark");
    writeSchemePref("system");
    expect(readSchemePref()).toBe("system");
    expect(root.dataset.scheme).toBeUndefined();
  });

  it("follows a choice made in another tab", () => {
    const { result } = renderHook(() => useSchemePref());
    localStorage.setItem(SCHEME_KEY, "dark");
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: SCHEME_KEY })); });
    expect([result.current, root.dataset.scheme]).toEqual(["dark", "dark"]);
    localStorage.clear();
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: null })); });
    expect([result.current, root.dataset.scheme]).toEqual(["system", undefined]);
  });

  it("still applies a choice that cannot be stored", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { result } = renderHook(() => useSchemePref());
    act(() => writeSchemePref("dark"));
    expect(root.dataset.scheme).toBe("dark");
    expect(result.current).toBe("dark");
  });
});

describe("useIsDark", () => {
  it("is the system's answer, unless a scheme was chosen", () => {
    const restore = stubMediaQueries((q) => q === "(prefers-color-scheme: dark)");
    const { result } = renderHook(() => useIsDark());
    expect(result.current).toBe(true);
    act(() => writeSchemePref("light"));
    expect(result.current).toBe(false);
    act(() => writeSchemePref("system"));
    expect(result.current).toBe(true);
    restore();
  });

  it("is dark on a light system when dark was chosen", () => {
    const { result } = renderHook(() => useIsDark());
    expect(result.current).toBe(false);
    act(() => writeSchemePref("dark"));
    expect(result.current).toBe(true);
  });
});

// A saved scheme has to be on the page before the first paint, so before React.
describe("the script in index.html", () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const run = () => new Function(script)();

  it("comes before anything that can paint", () => {
    expect(script).toContain(`"${SCHEME_KEY}"`);
    expect(html.indexOf("<script>")).toBeLessThan(html.indexOf("<body>"));
    expect(html.indexOf("<script>")).toBeLessThan(html.indexOf('type="module"'));
  });

  it.each([["dark", "dark"], ["light", "light"], ["purple", undefined]])("with %s stored, sets %s", (stored, expected) => {
    localStorage.setItem(SCHEME_KEY, stored);
    run();
    expect(root.dataset.scheme).toBe(expected);
  });

  it("does not break the page when storage is blocked", () => {
    blockStorage();
    expect(run).not.toThrow();
    expect(root.dataset.scheme).toBeUndefined();
  });
});
