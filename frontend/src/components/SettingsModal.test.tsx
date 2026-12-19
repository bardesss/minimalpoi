import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders, stubMediaQueries } from "../test/utils";
import { theme } from "../theme";
import SettingsModal from "./SettingsModal";

describe("SettingsModal", () => {
  it("renders the Import & export section and a close button", async () => {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    const dataBtn = await screen.findByRole("button", { name: "Import & export" });
    expect(dataBtn).toBeInTheDocument();
    await userEvent.click(dataBtn);
    expect(screen.getByText(/Import places/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close/i })).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    renderWithProviders(<SettingsModal onClose={onClose} />);
    await screen.findByRole("button", { name: "Import & export" });
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

it("hides admin-only sections from members", async () => {
  server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
  renderWithProviders(<SettingsModal onClose={() => {}} />);
  expect(await screen.findByRole("button", { name: "Import & export" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Place search" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Map" })).not.toBeInTheDocument();
});

it("hides the Tags section from members but shows it to admins", async () => {
  server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
  const { unmount } = renderWithProviders(<SettingsModal onClose={() => {}} />);
  expect(await screen.findByRole("button", { name: "Import & export" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Tags" })).not.toBeInTheDocument();
  unmount();
  server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 1, username: "ada", role: "admin", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
  renderWithProviders(<SettingsModal onClose={() => {}} />);
  expect(await screen.findByRole("button", { name: "Tags" })).toBeInTheDocument();
});

it("scrolls the mobile tab row sideways from a vertical wheel", async () => {
  // The row only scrolls in the mobile layout, which a narrow desktop window
  // gets too, and there a mouse has no other way past the last visible tab.
  const restore = stubMediaQueries((q) => q.includes("max-width: 768px"));
  try {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    const nav = (await screen.findByRole("button", { name: /^about$/i })).parentElement as HTMLElement;
    Object.defineProperty(nav, "scrollWidth", { configurable: true, value: 900 });
    Object.defineProperty(nav, "clientWidth", { configurable: true, value: 300 });
    const ev = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
    nav.dispatchEvent(ev);
    expect(nav.scrollLeft).toBe(120);
    expect(ev.defaultPrevented).toBe(true);
  } finally {
    restore();
  }
});

describe("SettingsModal in the shared shell", () => {
  async function open() {
    const onClose = vi.fn();
    const view = renderWithProviders(<SettingsModal onClose={onClose} />);
    const dialog = await screen.findByRole("dialog", { name: "Settings" });
    // The dialog of the test before this one takes its history entry back one
    // task after it closed. Let that pass, or it swallows the Back below.
    await act(() => new Promise((done) => { setTimeout(done, 20); }));
    return { ...view, onClose, dialog, backdrop: dialog.parentElement as HTMLElement };
  }

  it("lies over the page with the shared tint", async () => {
    const { container, dialog, backdrop } = await open();
    expect(container.contains(dialog)).toBe(false);
    expect(backdrop).toHaveStyle({ background: theme.scrim, zIndex: "2000" });
    expect(dialog).toHaveStyle({ width: "720px" });
  });

  it("closes on a click outside, the close button and Back, but not on a click inside", async () => {
    const { onClose, dialog, backdrop } = await open();
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(onClose).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("fills a phone instead of sliding up as a sheet", async () => {
    const restore = stubMediaQueries((q) => q.includes("max-width: 768px"));
    try {
      const { dialog, backdrop } = await open();
      expect(dialog.style).toMatchObject({ width: "100%", height: "100%" });
      expect(dialog.style.animation).toContain("fadeIn");
      expect(backdrop.style.alignItems).toBe("stretch");
    } finally {
      restore();
    }
  });
});
