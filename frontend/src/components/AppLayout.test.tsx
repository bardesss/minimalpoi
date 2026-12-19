import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AppLayout from "./AppLayout";
import { stubMediaQueries } from "../test/utils";

// useIsMobile and useMediaQuery both defer to window.matchMedia, so
// individual tests can override it (e.g. the very-wide-viewport breakpoint
// or the mobile breakpoint) the same way other suites stub matchMedia. The
// global jsdom stub answers false for every query (desktop layout).
vi.mock("../lib/useMediaQuery", () => ({
  useIsMobile: () =>
    typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 768px)").matches : false,
  useIsCoarsePointer: () => false,
  useMediaQuery: (query: string) =>
    typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false,
}));

// Overrides matchMedia so `(min-width: 1600px)` matches, mirroring the
// mobile-override pattern used elsewhere in the suite. Returns a restore fn.
function mockWideMatchMedia() {
  const original = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q === "(min-width: 1600px)",
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

const account = { username: "amy", role: "admin", onLogout: vi.fn(), onOpenSettings: vi.fn(), updateAvailable: false };

function renderLayout(over: Partial<React.ComponentProps<typeof AppLayout>> = {}) {
  return render(
    <MemoryRouter>
      <AppLayout
        routesEnabled sheetLabel="Places" collapsed={false}
        onCollapse={vi.fn()} onExpand={vi.fn()} reopenLabel="» 2 places"
        sidebar={<div>SIDEBAR</div>} main={<div>MAIN</div>} account={account}
        {...over}
      />
    </MemoryRouter>,
  );
}

describe("AppLayout", () => {
  it.each([["sidebar", "SIDEBAR"], ["main", "MAIN"]])("keeps the %s when the width crosses the phone breakpoint", (slot, label) => {
    let phone = true;
    const restore = stubMediaQueries((q) => q === "(max-width: 768px)" && phone);
    try {
      const layout = (collapsed: boolean) => (
        <MemoryRouter>
          <AppLayout
            routesEnabled sheetLabel="Places" collapsed={collapsed}
            onCollapse={vi.fn()} onExpand={vi.fn()} reopenLabel="» 2 places"
            sidebar={null} main={null} {...{ [slot]: <input aria-label={label} /> }} account={account}
          />
        </MemoryRouter>
      );
      const { rerender } = render(layout(false));
      const input = document.querySelector("input");
      phone = false;
      rerender(layout(false));
      expect(document.querySelector("input")).toBe(input);
      rerender(layout(true));
      expect(document.querySelector("input")).toBe(input);
      phone = true;
      rerender(layout(true));
      expect(document.querySelector("input")).toBe(input);
      expect(screen.getByLabelText(label)).toBeVisible();
    } finally {
      restore();
    }
  });

  let restore: (() => void) | null = null;
  afterEach(() => {
    restore?.();
    restore = null;
  });

  it("renders sidebar, main, nav toggle and the account menu", () => {
    renderLayout();
    expect(screen.getByText("SIDEBAR")).toBeInTheDocument();
    expect(screen.getByText("MAIN")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Routes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account (amy)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /log out/i })).not.toBeInTheDocument();
  });

  it("mobile: nav and account live in the sheet's handle row (no brand row, no footer)", () => {
    restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    renderLayout();
    const handle = screen.getByTestId("sheet-handle");
    expect(within(handle).getByRole("separator", { name: /drag to resize list/i })).toBeInTheDocument();
    expect(within(handle).getByRole("button", { name: "Account (amy)" })).toBeInTheDocument();
    expect(within(handle).getByRole("link", { name: "Routes" })).toBeInTheDocument();
    expect(screen.queryByText("MinimalPOI")).not.toBeInTheDocument();
  });

  it("mobile: the handle row uses the compact icon nav so it clears the grip", () => {
    restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    renderLayout();
    const handle = screen.getByTestId("sheet-handle");
    for (const name of ["Map", "Routes"]) {
      const link = within(handle).getByRole("link", { name });
      expect(link).toHaveAttribute("title", name);
      expect(link.textContent).toBe("");
    }
  });

  it("hides the nav toggle when routes are disabled", () => {
    renderLayout({ routesEnabled: false });
    expect(screen.queryByRole("link", { name: "Routes" })).not.toBeInTheDocument();
  });

  it("shows the reopen button when collapsed", () => {
    renderLayout({ collapsed: true });
    expect(screen.getByRole("button", { name: /2 places/i })).toBeInTheDocument();
    // Still there, for a dialog that was opened from it.
    expect(screen.getByText("SIDEBAR")).not.toBeVisible();
    expect(screen.getByText("SIDEBAR").closest("[inert]")).not.toBeNull();
  });

  it("mobile: shows the count it is given in the sheet header", () => {
    restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    renderLayout({ sheetCount: "12 of 47" });
    expect(within(screen.getByTestId("sheet-handle")).getByText("12 of 47")).toBeInTheDocument();
  });

  it("widens the sidebar on very wide viewports", () => {
    const restore = mockWideMatchMedia();
    try {
      renderLayout();
      expect(screen.getByRole("complementary")).toHaveStyle({ width: "640px" });
    } finally {
      restore();
    }
  });
});
