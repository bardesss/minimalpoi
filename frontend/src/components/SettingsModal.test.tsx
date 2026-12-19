import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders, stubMediaQueries, stubPhoneWidth } from "../test/utils";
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

const member = { id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" };
const asMember = () => server.use(http.get("/api/auth/me", () => HttpResponse.json(member)));
const groups = () => screen.getAllByRole("group").filter((g) => g.closest("nav")).map((g) => [
  document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent,
  ...within(g).getAllByRole("button").map((b) => b.textContent),
]);

afterEach(() => localStorage.clear());

describe("the groups", () => {
  it("shows an admin who each setting is for", async () => {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await screen.findByRole("button", { name: "Users" });
    expect(groups()).toEqual([
      ["You", "Preferences", "API access"],
      ["Shared", "Teams", "Categories", "Tags", "Import & export"],
      ["Administration", "Users", "Place search", "Map", "Features & security", "Backup & restore"],
    ]);
    expect(screen.getByRole("button", { name: "About" })).toBeInTheDocument();
  });

  it("leaves out what a member may not do", async () => {
    asMember();
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await screen.findByRole("button", { name: "Teams" });
    expect(groups()).toEqual([["You", "Preferences", "API access"], ["Shared", "Teams", "Categories", "Import & export"]]);
    expect(screen.queryByText("Administration")).not.toBeInTheDocument();
  });
});

describe("the last section", () => {
  it("is open again the next time", async () => {
    const first = renderWithProviders(<SettingsModal onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Teams" }));
    first.unmount();
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    expect(await screen.findByRole("button", { name: "Teams" })).toHaveAttribute("aria-current", "true");
    expect(await screen.findByRole("button", { name: "+ Add team" })).toBeInTheDocument();
  });

  it("is not opened for someone who may no longer see it", async () => {
    localStorage.setItem("minimalpoi.settingsSection", "users");
    const asked = vi.fn();
    asMember();
    server.use(http.get("/api/users", () => { asked(); return HttpResponse.json([]); }));
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    expect(await screen.findByRole("button", { name: "Preferences" })).toHaveAttribute("aria-current", "true");
    expect(await screen.findByLabelText("Preferred team")).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("settings on a phone", () => {
  let width: ReturnType<typeof stubPhoneWidth>;
  beforeEach(() => { width = stubPhoneWidth(true); });
  afterEach(() => width.restore());

  const row = (name: string) => screen.findByRole("button", { name });
  const goBack = () => act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
  const settle = () => act(() => new Promise((done) => { setTimeout(done, 20); }));
  const away = (el: HTMLElement) => el.closest("[inert]") != null && el.closest<HTMLElement>("[inert]")!.style.display === "none";

  async function open() {
    const onClose = vi.fn();
    renderWithProviders(<SettingsModal onClose={onClose} />);
    const nav = (await row("Categories")).closest("nav") as HTMLElement;
    await settle();
    return { onClose, nav };
  }

  it("starts with the list, also when a section is remembered", async () => {
    localStorage.setItem("minimalpoi.settingsSection", "teams");
    const { nav } = await open();
    expect(away(nav)).toBe(false);
    expect(screen.queryByRole("button", { name: "+ Add team" })).not.toBeInTheDocument();
    expect(nav.querySelector("[aria-current]")).toBeNull();
  });

  it("opens a section over the list, and goes back to its row", async () => {
    const { nav } = await open();
    await userEvent.click(await row("Categories"));
    expect(screen.getByRole("heading", { name: "Categories" })).toBeInTheDocument();
    expect(away(nav)).toBe(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to settings" })).toHaveFocus());
    await userEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(away(nav)).toBe(false);
    await waitFor(() => expect(within(nav).getByRole("button", { name: "Categories" })).toHaveFocus());
  });

  it("goes from a section to the list with Back or Escape, and only then closes", async () => {
    const { onClose, nav } = await open();
    for (const leave of [goBack, () => userEvent.keyboard("{Escape}")]) {
      await userEvent.click(within(nav).getByText("Teams"));
      await leave();
      expect(away(nav)).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
      await settle();
    }
    goBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes at once with the close button", async () => {
    const { onClose } = await open();
    await userEvent.click(await row("Teams"));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps what is typed when another section is opened and when the phone is turned", async () => {
    const { nav } = await open();
    await userEvent.click(await row("Categories"));
    await userEvent.click(await screen.findByRole("button", { name: "+ Add category" }));
    const name = screen.getByLabelText("Category name");
    await userEvent.type(name, "Bergh");
    await userEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    await userEvent.click(within(nav).getByText("Teams"));
    expect(away(name)).toBe(true);
    width.setPhone(false);
    expect(away(nav)).toBe(false);
    expect(within(nav).getByRole("button", { name: "Teams" })).toHaveAttribute("aria-current", "true");
    width.setPhone(true);
    expect(away(nav)).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    await userEvent.click(within(nav).getByText("Categories"));
    expect(screen.getByLabelText("Category name")).toBe(name);
    expect(name).toHaveValue("Bergh");
    expect(away(name)).toBe(false);
  });
});

describe("settings on a phone that starts sideways", () => {
  let width: ReturnType<typeof stubPhoneWidth>;
  beforeEach(() => { width = stubPhoneWidth(false); });
  afterEach(() => width.restore());

  it("keeps what is typed in the section it opened with", async () => {
    localStorage.setItem("minimalpoi.settingsSection", "categories");
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Add category" }));
    const name = screen.getByLabelText("Category name");
    await userEvent.type(name, "Bergh");
    width.setPhone(true);
    expect(name).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    await userEvent.click(screen.getByRole("button", { name: "Categories" }));
    expect(screen.getByLabelText("Category name")).toBe(name);
    expect(name).toHaveValue("Bergh");
  });

  it("passes the focus between the open name and Back when it is turned", async () => {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Teams" }));
    width.setPhone(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to settings" })).toHaveFocus());
    width.setPhone(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Teams" })).toHaveFocus());
  });

  it("asks for no more height than a phone on its side has", async () => {
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    const body = (await screen.findByRole("button", { name: "Teams" })).closest("nav")!.parentElement!;
    expect(body.style.minHeight).toBe("min(380px, 60vh)");
  });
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
    expect(dialog).toHaveStyle({ width: "760px" });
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
