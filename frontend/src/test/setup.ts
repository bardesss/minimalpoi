import "@testing-library/jest-dom/vitest";
import { act, cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { dropMoves } from "../lib/moveFocus";
import { dropDeletes } from "../lib/pendingDeletes";
import { server } from "./msw";

// findBy*/waitFor give up after 1s by default. A full run builds 133 jsdom
// environments and mounts a React tree per file, so an element that is only
// one MSW-backed fetch away can still take several seconds to appear while the
// machine is busy. That made unrelated files fail differently on every run of
// the whole suite while each passed on its own (issue #328). Wait longer: a
// test that is going to pass is unaffected, and one that is going to fail only
// takes longer to say so.
configure({ asyncUtilTimeout: 10000 });

// jsdom does not implement URL.createObjectURL / revokeObjectURL; stub them so
// tests can spy on them.
if (typeof URL.createObjectURL === "undefined") {
  URL.createObjectURL = () => "";
}
if (typeof URL.revokeObjectURL === "undefined") {
  URL.revokeObjectURL = () => {};
}

// jsdom does not implement Element.prototype.scrollIntoView; stub it so
// components that scroll a selected item into view (e.g. the sidebar POI list
// on marker select) don't throw. Individual tests can still spy by reassigning.
if (typeof window !== "undefined" && typeof Element.prototype.scrollIntoView === "undefined") {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom never performs real layout, so every element's offset*/client* sizes
// are 0. @tanstack/react-virtual (used by the POI sidebar list) reads these to
// size its scroll container; a 0-height container makes it compute an empty
// visible range (renders nothing), which would break any test that expects to
// find a POI card. Stub non-zero values so the virtualizer always has a
// deterministic, non-empty window to work with. Nothing else in the app reads
// these properties, so this is safe to apply globally.
if (typeof window !== "undefined") {
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 400 });
  Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, value: 600 });
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, value: 400 });
}

// jsdom does not implement matchMedia; stub it so useMediaQuery resolves to the
// desktop layout (matches: false) in tests. Guard on `window` first: node-env
// test files (e.g. api/portability.test.ts) have no `window` at all.
if (typeof window !== "undefined" && typeof window.matchMedia === "undefined") {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
// Hooks run last to first. This one comes after the others, and unmounts first,
// because closing a toast or a form can start a move as well.
afterEach(() => { cleanup(); dropMoves(); });
afterEach(() => server.resetHandlers());
// Deletes that wait for their undo outlive a component, and so a test.
afterEach(() => act(() => dropDeletes()));
afterAll(() => server.close());

// jsdom has no layout, so nothing ever resizes.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
