import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stubMediaQueries } from "../test/utils";
import { byFocusId, dropMoves, moveFocus, moveFocusTo } from "./moveFocus";

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `
    <input id="search">
    <div inert><button id="covered">Covered</button></div>
    <button id="off" disabled>Off</button>
    <button id="a">A</button>
    <button id="other">Other</button>
    <div data-focus-id="stop:1"><button>Navigate</button><button id="menu" aria-haspopup="menu">More</button><a href="#f">file</a></div>
    <div id="list" data-focus-id="list" tabindex="-1"></div>`;
});
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

const el = (id: string) => document.getElementById(id)!;
const settle = (ms = 0) => vi.advanceTimersByTime(ms);

it("skips what is gone, covered or disabled", () => {
  const gone = document.createElement("button");
  moveFocus(() => [null, gone, el("covered"), el("off"), el("a")]);
  settle();
  expect(el("a")).toHaveFocus();
});

it("leaves the focus where the user has put it", () => {
  moveFocus(() => [el("a")]);
  el("other").focus();
  settle();
  expect(el("other")).toHaveFocus();
});

it("stops waiting once the user presses something", () => {
  let late: Element | null = null;
  moveFocus(() => [late], { waitMs: 1000 });
  settle(100);
  document.dispatchEvent(new Event("pointerdown"));
  late = el("a");
  settle(1000);
  expect(document.body).toHaveFocus();
});

it("waits for the first candidate, and then takes the next", () => {
  moveFocus(() => [null, el("a")], { waitMs: 1000 });
  settle(500);
  expect(document.body).toHaveFocus();
  settle(600);
  expect(el("a")).toHaveFocus();
});

it("takes the focus from something that is about to go", () => {
  el("menu").focus();
  moveFocus(() => [el("a")], { leaving: el("menu") });
  settle();
  expect(el("a")).toHaveFocus();
});

it.each(["(max-width: 768px)", "(pointer: coarse)"])("does not open the keyboard where %s", (query) => {
  const restore = stubMediaQueries((q) => q === query);
  moveFocus(() => [el("search"), el("a")]);
  settle();
  restore();
  expect(el("a")).toHaveFocus();
});

it("gives a row's menu before its other buttons", () => {
  expect(byFocusId("stop:1")).toEqual([el("menu")]);
});

it("falls back on the list when the item is not on screen", () => {
  moveFocusTo(["stop:2"]);
  settle();
  expect(el("list")).toHaveFocus();
});

it("may give a file input the focus on a phone, as it opens no keyboard", () => {
  const restore = stubMediaQueries((q) => q === "(pointer: coarse)");
  const file = Object.assign(document.createElement("input"), { type: "file" });
  document.body.append(file);
  moveFocus(() => [file, el("a")]);
  settle();
  restore();
  expect(file).toHaveFocus();
});

it("stops trying once its moves are dropped", () => {
  let late: Element | null = null;
  moveFocus(() => [late], { waitMs: 1000 });
  settle(100);
  dropMoves();
  late = el("a");
  settle(1000);
  expect(document.body).toHaveFocus();
  expect(vi.getTimerCount()).toBe(0);
});
