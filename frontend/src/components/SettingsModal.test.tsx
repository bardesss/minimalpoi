import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders, stubMediaQueries } from "../test/utils";
import SettingsModal from "./SettingsModal";

describe("SettingsModal", () => {
  it("renders the Data & backups section and a close button", async () => {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    const dataBtn = await screen.findByRole("button", { name: "Data & backups" });
    expect(dataBtn).toBeInTheDocument();
    await userEvent.click(dataBtn);
    expect(screen.getByText(/Import places/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close/i })).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    renderWithProviders(<SettingsModal onClose={onClose} />);
    await screen.findByRole("button", { name: "Data & backups" });
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

it("hides admin-only sections from members", async () => {
  server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
  renderWithProviders(<SettingsModal onClose={() => {}} />);
  expect(await screen.findByRole("button", { name: "Data & backups" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Connections" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Map" })).not.toBeInTheDocument();
});

it("hides the Tags section from members but shows it to admins", async () => {
  server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
  const { unmount } = renderWithProviders(<SettingsModal onClose={() => {}} />);
  expect(await screen.findByRole("button", { name: "Data & backups" })).toBeInTheDocument();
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
