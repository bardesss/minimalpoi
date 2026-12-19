import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, stubPhoneWidth } from "../test/utils";
import AppShell from "./AppShell";

vi.mock("./MapView", () => ({
  default: ({ onSelect }: { onSelect: (id: number) => void }) => <button onClick={() => onSelect(2)}>Pin of Vondelpark</button>,
}));

const VIEW = 200;
const SECTION = 300;
const FIELD_IN_SECTION = 100;

const scroller = () => screen.getByRole("group", { name: "Place actions" }).closest<HTMLElement>(".poi-scroll")!;
const sections = () => [...scroller().querySelectorAll<HTMLElement>("[data-detail-section]")];
const topOf = (name: string) => sections().findIndex((s) => s.dataset.detailSection === name) * SECTION;

/** jsdom has no layout: every section is 300px high, in a view of 200px. */
function layout(this: Element): DOMRect {
  const box = (top: number, height: number) => ({ top, height, bottom: top + height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) });
  const view = this.closest<HTMLElement>(".poi-scroll");
  if (!view) return box(0, 0);
  if (this === view) return box(0, VIEW);
  const own = this.closest<HTMLElement>("[data-detail-section]");
  const start = own ? [...view.querySelectorAll("[data-detail-section]")].indexOf(own) * SECTION - view.scrollTop : -view.scrollTop;
  return this === own ? box(start, SECTION) : box(start + (own ? FIELD_IN_SECTION : 0), 40);
}

let view: ReturnType<typeof stubPhoneWidth>;
beforeEach(() => {
  view = stubPhoneWidth(true);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(layout);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(VIEW);
});
afterEach(() => { view.restore(); vi.restoreAllMocks(); });

async function open(phone = true) {
  view.setPhone(phone);
  const user = userEvent.setup();
  renderWithProviders(<AppShell />);
  await user.click(await screen.findByText("Café Modern"));
  await screen.findByPlaceholderText(/share a comment/i);
  return user;
}
const field = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/share a comment/i);
const grip = () => screen.getByRole("separator", { name: "Drag to resize details" });
function scrollTo(top: number) {
  scroller().scrollTop = top;
  fireEvent.scroll(scroller());
}
const focus = (el: HTMLElement) => act(() => el.focus());

describe("the height of the detail sheet", () => {
  it("is the same after turning the phone there and back", async () => {
    await open();
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    view.setPhone(false);
    view.setPhone(true);
    expect(grip()).toHaveAttribute("aria-valuetext", "full");
  });

  it("is the lowest for another place, and for the same one opened again", async () => {
    const user = await open();
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    await user.click(screen.getByRole("button", { name: "Pin of Vondelpark" }));
    await screen.findByRole("heading", { name: "Vondelpark" });
    expect(grip()).toHaveAttribute("aria-valuetext", "peek");
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByText("Vondelpark"));
    expect(grip()).toHaveAttribute("aria-valuetext", "peek");
  });
});

describe.each([["portrait to landscape", true], ["landscape to portrait", false]])("the focus in the details, %s", (_, phone) => {
  it("stays in the comment, at the same letter, and in view", async () => {
    const user = await open(phone);
    scrollTo(topOf("reviews"));
    await user.type(field(), "Good soup");
    field().setSelectionRange(4, 4);
    view.setPhone(!phone);
    expect(field()).toHaveFocus();
    expect(field().selectionStart).toBe(4);
    // In the middle of the view.
    expect(scroller().scrollTop).toBe(topOf("reviews") + FIELD_IN_SECTION - (VIEW - 40) / 2);
  });

  it("stays in view when the sheet gets its height later, until somebody scrolls", async () => {
    const user = await open(phone);
    scrollTo(topOf("reviews"));
    await user.type(field(), "Good soup");
    const observers = new Map<() => void, Element>();
    const resize = () => { for (const [fire, el] of [...observers]) if (el === scroller()) fire(); };
    vi.stubGlobal("ResizeObserver", class {
      fire: () => void;
      constructor(fn: () => void) { this.fire = fn; }
      observe(el: Element) { observers.set(this.fire, el); }
      unobserve() {}
      disconnect() { observers.delete(this.fire); }
    });
    view.setPhone(!phone);
    const centred = scroller().scrollTop;
    scroller().scrollTop = 5;
    resize();
    expect(scroller().scrollTop).toBe(centred);
    scrollTo(5);
    resize();
    expect(scroller().scrollTop).toBe(5);
    vi.unstubAllGlobals();
  });

  it.each(["Rate 3", "Edit place", "More actions", "Share"])("stays on %s", async (name) => {
    await open(phone);
    focus(screen.getByRole("button", { name }));
    view.setPhone(!phone);
    expect(screen.getByRole("button", { name })).toHaveFocus();
  });

  it("goes from an open menu to its button", async () => {
    const user = await open(phone);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Delete place" })).toHaveFocus();
    view.setPhone(!phone);
    expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus();
  });

  it("stays on the answer to an open question", async () => {
    const user = await open(phone);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete place" }));
    focus(screen.getByRole("button", { name: "Delete place" }));
    view.setPhone(!phone);
    expect(screen.getByRole("button", { name: "Delete place" })).toHaveFocus();
  });
});

describe("the focus in the details", () => {
  it("goes between Close and Back to list", async () => {
    view.restore();
    // A phone in landscape has the width of a narrow desktop.
    const wide = { now: false };
    const listeners = new Set<() => void>();
    const media = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      get matches() { return query === (wide.now ? "(min-width: 769px) and (max-width: 1279px)" : "(max-width: 768px)"); },
      media: query,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }) as unknown as MediaQueryList);
    const turn = (to: boolean) => { wide.now = to; act(() => { for (const fn of [...listeners]) fn(); }); };
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await user.click(await screen.findByText("Café Modern"));
    focus(screen.getByRole("button", { name: "Close" }));
    turn(true);
    expect(screen.getByRole("button", { name: /back to list/i })).toHaveFocus();
    turn(false);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    media.mockRestore();
  });

  it("never goes to a text field that did not have it", async () => {
    await open();
    scrollTo(topOf("reviews"));
    view.setPhone(false);
    expect(field()).not.toHaveFocus();
    view.setPhone(true);
    expect(field()).not.toHaveFocus();
  });
});

describe("the place in the details", () => {
  it.each([["portrait to landscape", true], ["landscape to portrait", false]])("is the same section after a turn: %s", async (_, phone) => {
    await open(phone);
    scrollTo(topOf("tags") + 40);
    view.setPhone(!phone);
    expect(scroller().scrollTop).toBe(topOf("tags"));
  });

  it("is not lost when everything fits after one turn", async () => {
    await open(false);
    scrollTo(topOf("reviews"));
    const height = vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(() => {});
    view.setPhone(true);
    // The browser reports the scroll that the turn itself caused.
    fireEvent.scroll(scroller());
    height.mockRestore();
    expect(scroller().scrollTop).toBe(0);
    view.setPhone(false);
    expect(scroller().scrollTop).toBe(topOf("reviews"));
  });

  it("follows the scrolling, not a control that was scrolled out of view", async () => {
    await open();
    focus(screen.getByRole("button", { name: "Share" }));
    scrollTo(topOf("reviews"));
    view.setPhone(false);
    expect(screen.getByRole("button", { name: "Share" })).toHaveFocus();
    expect(scroller().scrollTop).toBe(topOf("reviews"));
  });

  it("is the top for another place", async () => {
    const user = await open(false);
    scrollTo(topOf("reviews"));
    await user.click(screen.getByText("Vondelpark"));
    await waitFor(() => expect(scroller().scrollTop).toBe(0));
    view.setPhone(true);
    expect(scroller().scrollTop).toBe(0);
  });
});
