// NOTE: shared MSW server lifecycle is managed globally by src/test/setup.ts —
// do NOT redeclare beforeAll/afterEach/afterAll. This test uses the default
// pois/categories/settings handlers from test/msw.ts. (Later tasks 13/15/18
// extend this file and re-import `server`/`http`/`HttpResponse`/`samplePois`
// when they add per-test `server.use(...)` overrides.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { renderWithProviders, stubMediaQueries, stubPhoneWidth } from "../test/utils";
import { server, samplePois, sampleSettings } from "../test/msw";
import AppShell from "./AppShell";

/** Just enough of a map for its centre: 1, 2 at first, and 5, 6 under the crosshair. */
const centredMap = {
  getZoom: () => 10,
  getCenter: () => ({ lng: 1, lat: 2 }),
  getContainer: () => ({ clientWidth: 100, clientHeight: 100 }),
  unproject: () => ({ lng: 5, lat: 6 }),
  flyTo: () => {},
  fitBounds: () => {},
};
let fakeMap: typeof centredMap | null = null;

const mapPropsSpy = vi.fn();
const mapHighlightSpy = vi.fn();
const mapViewPropsSpy = vi.fn();
vi.mock("./MapView", () => ({
  default: (props: {
    pois: { id: number }[];
    highlightId?: number | null;
    addMode: boolean;
    draftPin?: { lng: number; lat: number } | null;
    onDraftPinMove?: (c: { lng: number; lat: number }) => void;
    mapRef: { current: unknown };
  }) => {
    mapPropsSpy(props.pois);
    mapHighlightSpy(props.highlightId ?? null);
    mapViewPropsSpy(props);
    props.mapRef.current = fakeMap;
    return null;
  },
}));

describe("AppShell", () => {
  it("loads POIs into the sidebar list", async () => {
    renderWithProviders(<AppShell />);
    expect(await screen.findByText("Café Modern")).toBeInTheDocument();
    expect(screen.getByText("Vondelpark")).toBeInTheDocument();
    expect(screen.getByText(/2 places/i)).toBeInTheDocument();
  });

  it("does not say there are no places while they are on their way", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.get("/api/pois", async () => { await held; return HttpResponse.json(samplePois); }));
    renderWithProviders(<AppShell />);
    expect(await screen.findByText("Loading your places")).toBeInTheDocument();
    expect(screen.queryByText(/0 places/)).not.toBeInTheDocument();
    release();
    expect(await screen.findByText("2 places")).toBeInTheDocument();
  });

  it("renders the category legend with live counts", async () => {
    renderWithProviders(<AppShell />);
    // Legend + sidebar filter chips both render category names; expect at least one of each
    expect((await screen.findAllByText("Restaurants")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Nature").length).toBeGreaterThan(0);
  });

  it("search narrows both the list and the map source", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.type(screen.getByLabelText(/search places/i), "vondel");
    expect(screen.queryByText("Café Modern")).not.toBeInTheDocument();
    expect(screen.getByText("Vondelpark")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 places")).toBeInTheDocument();
    const calls = mapPropsSpy.mock.calls;
    const lastPois = calls[calls.length - 1][0] as { id: number }[];
    expect(lastPois.map((p) => p.id)).toEqual([2]);
  });

  it("category chip filters the list", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    // Filter chip for Nature has aria-pressed attribute (to distinguish from POI card category names)
    await user.click(screen.getByRole("button", { name: /nature/i, pressed: false }));
    expect(screen.queryByText("Café Modern")).not.toBeInTheDocument();
    expect(screen.getByText("Vondelpark")).toBeInTheDocument();
  });

  it("clears the search, the categories and the visited filter in one go", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /nature/i, pressed: false }));
    await user.selectOptions(screen.getByLabelText(/filter by visited/i), "visited");
    await user.type(screen.getByLabelText(/search places/i), "zzz");
    expect(await screen.findByText("No places match “zzz”, Nature, Visited")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Café Modern")).toBeInTheDocument();
    expect(screen.getByText("2 places")).toBeInTheDocument();
    expect(screen.getByLabelText(/search places/i)).toHaveValue("");
    expect(screen.getByLabelText(/filter by visited/i)).toHaveValue("any");
    expect(screen.getByRole("button", { name: /nature/i, pressed: false })).toBeInTheDocument();
  });

  it("stops filtering on a category that was deleted", async () => {
    const user = userEvent.setup();
    const { client } = renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /nature/i, pressed: false }));
    expect(screen.queryByText("Café Modern")).not.toBeInTheDocument();
    act(() => client.setQueryData(["categories"], [{ id: 1, name: "Restaurants", color: "#E1574C", icon: "utensils", created_by: 1 }]));
    expect(await screen.findByText("Café Modern")).toBeInTheDocument();
  });

  it("says so when the filters hide the place just added", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/pois", () => HttpResponse.json({ ...samplePois[0], id: 99, name: "Café X" }, { status: 201 })));
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.type(screen.getByLabelText(/search places/i), "vondel");
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await user.type(screen.getByLabelText(/^name$/i), "Café X");
    await user.type(screen.getByLabelText(/latitude/i), "52.37");
    await user.type(screen.getByLabelText(/longitude/i), "4.9");
    await user.click(screen.getByRole("button", { name: /^add place$/i }));
    const message = await screen.findByText("Added Café X. Your filters hide it.");
    await user.click(within(message.parentElement!).getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText(/search places/i)).toHaveValue("");
  });

  /** Adds a place the search hides, with the form opened by `openForm`. */
  async function addHidden(user: ReturnType<typeof userEvent.setup>, search = "vondel") {
    const pois = [...samplePois];
    server.use(
      http.get("/api/pois", () => HttpResponse.json(pois)),
      http.post("/api/pois", () => { const x = { ...samplePois[0], id: 99, name: "Café X" }; pois.push(x); return HttpResponse.json(x, { status: 201 }); }),
    );
    await screen.findByText("Café Modern");
    await user.type(screen.getByLabelText(/search places/i), search);
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await user.type(screen.getByLabelText(/^name$/i), "Café X");
    await user.type(screen.getByLabelText(/latitude/i), "52.37");
    await user.type(screen.getByLabelText(/longitude/i), "4.9");
    await user.click(screen.getByRole("button", { name: /^add place$/i }));
    return await screen.findByText("Added Café X. Your filters hide it.");
  }
  async function pressClear(user: ReturnType<typeof userEvent.setup>, message: HTMLElement) {
    within(message.parentElement!).getByRole("button", { name: "Clear filters" }).focus();
    await user.keyboard("{Enter}");
  }

  it("puts the focus in the search box after Clear filters in the toast", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await pressClear(user, await addHidden(user));
    await waitFor(() => expect(screen.getByLabelText(/search places/i)).toHaveFocus());
  });

  it("puts the focus on the button that opens the sidebar when that is collapsed", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    const message = await addHidden(user);
    await user.click(screen.getByRole("button", { name: /collapse panel/i }));
    await pressClear(user, message);
    await waitFor(() => expect(screen.getByRole("button", { name: /^» /i })).toHaveFocus());
  });

  it("puts the focus on Back to list when the new place covers the list", async () => {
    const restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    try {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />);
      const message = await addHidden(user);
      await screen.findByRole("button", { name: /back to list/i });
      await pressClear(user, message);
      await waitFor(() => expect(screen.getByRole("button", { name: /back to list/i })).toHaveFocus());
      // The form that opened this detail is gone, so closing it goes to the place itself.
      await user.keyboard("{Enter}");
      await waitFor(() => expect(document.activeElement).toHaveAttribute("data-focus-id", "poi:99"));
    } finally { restore(); }
  });

  it("mobile: never puts the focus in the search box, which would open the keyboard", async () => {
    const restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    try {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />);
      await screen.findByText("Café Modern");
      await user.type(screen.getByLabelText(/search places/i), "vondel");
      await user.click(screen.getByRole("button", { name: "Clear filters" }));
      await waitFor(() => expect(screen.getByRole("group", { name: "Places" })).toHaveFocus());
    } finally { restore(); }
  });

  describe("the focus after closing the Add place form", () => {
    const phone = (q: string) => q === "(max-width: 768px)";
    it.each([["on desktop", () => false], ["on a phone", phone]])("goes to Add place %s", async (_where, media) => {
      const restore = stubMediaQueries(media);
      try {
        renderWithProviders(<AppShell />);
        await screen.findByText("Café Modern");
        screen.getByRole("button", { name: /add place/i }).focus();
        await userEvent.keyboard("{Enter}");
        await userEvent.type(screen.getByLabelText(/^name$/i), "Café X");
        screen.getByRole("button", { name: "Cancel" }).focus();
        await userEvent.keyboard("{Enter}");
        screen.getByRole("button", { name: "Discard" }).focus();
        await userEvent.keyboard("{Enter}");
        await waitFor(() => expect(screen.getByRole("button", { name: /add place/i })).toHaveFocus());
      } finally { restore(); }
    });

    it("goes to Add place, not to the place that was open beside it on a narrow desktop", async () => {
      const restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
      try {
        renderWithProviders(<AppShell />);
        await userEvent.click(await screen.findByRole("button", { name: /café modern/i }));
        await screen.findByRole("button", { name: /back to list/i });
        screen.getByRole("button", { name: /add place/i }).focus();
        await userEvent.keyboard("{Enter}");
        await userEvent.keyboard("{Escape}");
        await screen.findByRole("button", { name: /back to list/i });
        await waitFor(() => expect(screen.getByRole("button", { name: /add place/i })).toHaveFocus());
      } finally { restore(); }
    });

    it("is there beside an open place on a phone, and goes back to that place", async () => {
      const restore = stubMediaQueries(phone);
      try {
        renderWithProviders(<AppShell />);
        await userEvent.click(await screen.findByRole("button", { name: /café modern/i }));
        const open = () => screen.getByRole("heading", { name: "Café Modern" });
        expect(open()).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Add place" }));
        expect(screen.getByRole("dialog", { name: "Add a new place" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(open()).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole("button", { name: "Add place" })).toHaveFocus());
      } finally { restore(); }
    });

    it("goes to Add place after Escape", async () => {
      renderWithProviders(<AppShell />);
      await screen.findByText("Café Modern");
      await userEvent.click(screen.getByRole("button", { name: /add place/i }));
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.getByRole("button", { name: /add place/i })).toHaveFocus());
    });
  });

  it("says so when logging out fails", async () => {
    server.use(http.post("/api/auth/logout", () => HttpResponse.error()));
    renderWithProviders(<AppShell />);
    await userEvent.click(await screen.findByRole("button", { name: /^account/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    expect(await screen.findByText("Couldn't log out. Check your connection and try again.")).toBeInTheDocument();
  });

  it("gives the focus to the list once Retry has loaded it", async () => {
    server.use(http.get("/api/pois", () => HttpResponse.json({}, { status: 500 }), { once: true }));
    renderWithProviders(<AppShell />);
    (await screen.findByRole("button", { name: "Retry" })).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("group", { name: "Places" })).toHaveFocus());
  });

  it("gives the focus to the opposite button when the sidebar is collapsed and opened again", async () => {
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    screen.getByRole("button", { name: "Collapse panel" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: /^» / })).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Collapse panel" })).toHaveFocus());
  });

  it("creates a place and selects it", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/pois", async ({ request }) => {
        const body = (await request.json()) as { name: string; lat: number; lng: number };
        return HttpResponse.json({ ...samplePois[0], id: 99, name: body.name, lat: body.lat, lng: body.lng }, { status: 201 });
      }),
      http.get("/api/pois", () => HttpResponse.json([...samplePois, { ...samplePois[0], id: 99, name: "Created Place" }])),
    );
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
    await user.type(screen.getByLabelText(/^name$/i), "Created Place");
    await user.type(screen.getByLabelText(/latitude/i), "52.37");
    await user.type(screen.getByLabelText(/longitude/i), "4.9");
    await user.click(screen.getByRole("button", { name: /^add place$/i })); // submit
    // After creation the invalidated GET returns "Created Place"; it appears in sidebar + detail panel
    expect((await screen.findAllByText("Created Place")).length).toBeGreaterThan(0);
  });

  it("hides the Routes nav when routes_enabled is false", async () => {
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    expect(screen.queryByRole("link", { name: /routes/i })).not.toBeInTheDocument();
  });

  it("shows the Routes nav when routes_enabled is true", async () => {
    server.use(
      http.get("/api/settings/map", () =>
        HttpResponse.json({ ...sampleSettings, routes_enabled: true }),
      ),
    );
    renderWithProviders(<AppShell />);
    const link = await screen.findByRole("link", { name: /routes/i });
    expect(link).toHaveAttribute("href", "/routes");
  });

  it("focuses search after the '/' hotkey re-expands a collapsed sidebar", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    // Collapse the sidebar — this hides the search input.
    await user.click(screen.getByRole("button", { name: /collapse panel/i }));
    expect(screen.getByLabelText(/search places/i)).not.toBeVisible();
    // Fire the global hotkey; the sidebar comes back, and focus should land on
    // the search input once it can take it.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    });
    const search = await screen.findByLabelText(/search places/i);
    await waitFor(() => expect(search).toHaveFocus());
  });

  it("deletes a place: closes the detail, takes it off the list, and Undo brings it back", async () => {
    const user = userEvent.setup();
    const asked = vi.fn();
    server.use(http.delete("/api/pois/:id", () => { asked(); return new HttpResponse(null, { status: 204 }); }));
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await screen.findByRole("button", { name: /edit place/i });
    await user.click(screen.getByRole("button", { name: /more actions/i }));
    await user.click(screen.getByRole("menuitem", { name: /delete place/i }));
    await user.click(screen.getByRole("button", { name: "Delete place" }));
    expect(screen.queryByRole("heading", { name: "Café Modern" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /café modern/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: /café modern/i })).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });

  describe("the focus after deleting a place with the keyboard", () => {
    async function removePlace(user: ReturnType<typeof userEvent.setup>) {
      (await screen.findByRole("button", { name: /more actions/i })).focus();
      await user.keyboard("{Enter}{Enter}");
      screen.getByRole("button", { name: "Delete place" }).focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus());
    }

    it("goes to the place that came back with Undo", async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />, { route: "/?place=1" });
      await removePlace(user);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("button", { name: /café modern/i })).toHaveFocus());
    });

    it("goes to the list when a filter hides the place that came back", async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />, { route: "/?place=1" });
      await user.type(await screen.findByLabelText(/search places/i), "vondel");
      await removePlace(user);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("group", { name: "Places" })).toHaveFocus());
    });

    it("goes to the button that opens the sidebar when that is collapsed", async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />, { route: "/?place=1" });
      await user.click(await screen.findByRole("button", { name: /collapse panel/i }));
      await removePlace(user);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("button", { name: /^» /i })).toHaveFocus());
    });
  });

  it("member sees no Edit/Delete on others' POI", async () => {
    server.use(http.get("/api/auth/me", () => HttpResponse.json({ id: 2, username: "mem", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" })));
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    expect(await screen.findByRole("heading", { name: "Café Modern" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit place/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more actions/i })).not.toBeInTheDocument();
  });

  it("preselects a POI from the ?place= deep-link", async () => {
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    // DetailPanel is unique in exposing an "Edit place" button; the sidebar card also shows the name, so assert on the panel-only control.
    expect(await screen.findByRole("button", { name: /edit place/i })).toBeInTheDocument();
  });

  it("keeps the selected place open even when search filters it out of the list", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    // Detail panel for POI 1 (Café Modern) is open — the panel-only "Edit place" button.
    expect(await screen.findByRole("button", { name: /edit place/i })).toBeInTheDocument();
    // Type a query that matches nothing; the sidebar list empties but selection persists.
    await user.type(screen.getByLabelText(/search places/i), "zzzznomatch");
    expect(screen.getByRole("button", { name: /edit place/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Café Modern" })).toBeInTheDocument();
  });
});

describe("AppShell detail placement", () => {
  let restore: (() => void) | null = null;
  afterEach(() => { restore?.(); restore = null; });

  it("narrow desktop: shows the detail inside the sidebar, hiding the list, and returns to it", async () => {
    restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    const back = await screen.findByRole("button", { name: /back to list/i });
    expect(screen.getByLabelText(/search places/i).closest("[inert]")).not.toBeNull();
    await user.click(back);
    expect(screen.queryByRole("button", { name: /back to list/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/search places/i).closest("[inert]")).toBeNull();
  });

  it("keeps the place form and its text when the phone is turned", async () => {
    const width = stubPhoneWidth(true);
    restore = width.restore;
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    fireEvent.click(screen.getByRole("button", { name: /add place/i }));
    fireEvent.change(screen.getByLabelText(/^name$/i), { target: { value: "Typed" } });
    width.setPhone(false);
    expect(screen.getByRole("complementary")).toBeInTheDocument();
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Typed");
    width.setPhone(true);
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Typed");
  });

  it("mobile: shows the detail sheet and hides the list sheet", async () => {
    restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    expect(await screen.findByRole("separator", { name: /drag to resize details/i })).toBeInTheDocument();
    // The hidden list sheet's separator keeps its aria-label, but an
    // aria-hidden ancestor blanks its computed accessible name — so it can't
    // be found by accessible name here; look it up by the attribute instead.
    const listHandle = document.querySelector('[aria-label="Drag to resize list"]') as HTMLElement;
    expect(listHandle).not.toBeNull();
    expect(listHandle.closest("section")).toHaveAttribute("inert");
  });

  it("wide desktop (default): keeps the overlay panel", async () => {
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    expect(await screen.findByRole("button", { name: /edit place/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /back to list/i })).not.toBeInTheDocument();
  });

  it("narrow desktop: the '/' hotkey closes the in-sidebar detail and focuses search", async () => {
    restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await screen.findByRole("button", { name: /back to list/i });
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /back to list/i })).not.toBeInTheDocument());
    const search = screen.getByLabelText(/search places/i);
    expect(search.closest("[inert]")).toBeNull();
    await waitFor(() => expect(search).toHaveFocus());
  });

  it("mobile: focusing a list card does not highlight its pin", async () => {
    restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    renderWithProviders(<AppShell />);
    const card = (await screen.findByText("Café Modern")).closest("button") as HTMLElement;
    mapHighlightSpy.mockClear();
    act(() => { card.focus(); });
    expect(mapHighlightSpy).not.toHaveBeenCalledWith(1);
  });
});

describe("picking a location on a phone", () => {
  let width: ReturnType<typeof stubPhoneWidth>;
  beforeEach(() => { width = stubPhoneWidth(true); fakeMap = centredMap; });
  afterEach(() => { width.restore(); fakeMap = null; });

  const listSheet = () => screen.getByText("Café Modern").closest("section")!;
  const grip = () => listSheet().querySelector('[role="separator"]')!;

  async function pick() {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    // Not where it starts, so coming back to the start would show.
    fireEvent.keyDown(grip(), { key: "ArrowUp" });
    expect(grip()).toHaveAttribute("aria-valuetext", "full");
    await user.click(screen.getByRole("button", { name: "Add place" }));
    expect(listSheet()).not.toHaveAttribute("inert");
    await user.click(screen.getByRole("button", { name: "Pick on map" }));
    expect(listSheet()).toHaveAttribute("inert");
    expect(listSheet()).not.toBeVisible();
    return user;
  }
  function expectSheetBack() {
    expect(listSheet()).toBeVisible();
    expect(listSheet()).not.toHaveAttribute("inert");
    expect(grip()).toHaveAttribute("aria-valuetext", "full");
  }

  it.each(["Use this location", "Cancel"])("puts the list sheet away until %s", async (button) => {
    const user = await pick();
    await user.click(screen.getByRole("button", { name: button }));
    expect(screen.getByRole("button", { name: "Pick on map" })).toHaveFocus();
    expectSheetBack();
  });

  it("brings the list sheet back after Escape", async () => {
    const user = await pick();
    await user.keyboard("{Escape}");
    await waitFor(expectSheetBack);
  });

  it("brings the list sheet back after Back", async () => {
    await pick();
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    await waitFor(expectSheetBack);
  });

  it("keeps the picked spot when the phone is turned", async () => {
    const user = await pick();
    await user.click(screen.getByRole("button", { name: "Use this location" }));
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("6");
    width.setPhone(false);
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("6");
    expect(screen.getByLabelText(/longitude/i)).toHaveValue("5");
  });

  it("puts the sheet of a selected place away too", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: "Add place" }));
    act(() => { mapViewPropsSpy.mock.lastCall![0].onSelect(1); });
    const sheet = screen.getByRole("separator", { name: /resize details/i }).closest("section")!;
    await user.click(screen.getByRole("button", { name: "Pick on map" }));
    expect(sheet).not.toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(sheet).toBeVisible();
  });

  it("shows the form in landscape, and the crosshair again in portrait", async () => {
    await pick();
    width.setPhone(false);
    expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use this location" })).not.toBeInTheDocument();
    expect(screen.getByText("Café Modern")).toBeVisible();
    expect(document.activeElement).not.toBe(document.body);
    width.setPhone(true);
    expect(screen.getByRole("button", { name: "Use this location" })).toBeInTheDocument();
    expect(listSheet()).not.toBeVisible();
  });
});

describe("AppShell draft pin", () => {
  afterEach(() => {
    mapViewPropsSpy.mockClear();
  });

  it("follows typed lat/lng while adding a place on desktop", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
    await user.type(screen.getByLabelText(/latitude/i), "52.4");
    await user.type(screen.getByLabelText(/longitude/i), "4.95");
    await waitFor(() => {
      const last = mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0];
      expect(last.draftPin).toEqual({ lat: 52.4, lng: 4.95 });
    });
  });

  it("updates the form latitude when the map reports a dragged draft pin", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
    const last = mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0] as {
      onDraftPinMove?: (c: { lng: number; lat: number }) => void;
    };
    act(() => {
      last.onDraftPinMove?.({ lng: 4.95, lat: 52.4 });
    });
    await waitFor(() => {
      expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.4");
    });
  });

  it("clears the draft pin when the form is closed", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
    await user.type(screen.getByLabelText(/latitude/i), "52.4");
    await user.type(screen.getByLabelText(/longitude/i), "4.95");
    await waitFor(() => {
      const last = mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0];
      expect(last.draftPin).toEqual({ lat: 52.4, lng: 4.95 });
    });
    await user.click(screen.getByRole("button", { name: /close/i }));
    await waitFor(() => {
      const last = mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0];
      expect(last.draftPin).toBeNull();
    });
  });

  it("never shows a draft pin on mobile", async () => {
    const restore = stubMediaQueries((q) => q === "(max-width: 768px)");
    try {
      const user = userEvent.setup();
      renderWithProviders(<AppShell />);
      await screen.findByText("Café Modern");
      await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
      await user.type(screen.getByLabelText(/latitude/i), "52.4");
      await user.type(screen.getByLabelText(/longitude/i), "4.95");
      await waitFor(() => {
        expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.4");
      });
      const last = mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0];
      expect(last.draftPin).toBeNull();
    } finally {
      restore();
    }
  });
});

describe("AppShell docked edit form (desktop)", () => {
  let restore: (() => void) | null = null;
  afterEach(() => { restore?.(); restore = null; mapViewPropsSpy.mockClear(); });

  // Records every PATCH/POST to /api/pois so a test can prove which place a
  // save hit (and that it didn't create a copy).
  function recordWrites() {
    const writes: string[] = [];
    server.use(
      http.patch("/api/pois/:id", async ({ params, request }) => {
        writes.push(`PATCH ${params.id as string}`);
        const body = (await request.json()) as { name?: string };
        const base = samplePois.find((p) => p.id === Number(params.id)) ?? samplePois[0];
        return HttpResponse.json({ ...base, ...body });
      }),
      http.post("/api/pois", async ({ request }) => {
        writes.push("POST");
        const body = (await request.json()) as { name: string };
        return HttpResponse.json({ ...samplePois[0], id: 99, name: body.name }, { status: 201 });
      }),
    );
    return writes;
  }

  function lastMapProps() {
    return mapViewPropsSpy.mock.calls[mapViewPropsSpy.mock.calls.length - 1][0] as {
      onSelect: (id: number) => void;
      addMode: boolean;
    };
  }

  it("saves the edited place even if another place gets selected mid-edit", async () => {
    const writes = recordWrites();
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await user.click(await screen.findByRole("button", { name: /edit place/i }));
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Café Modern");
    // Selection changes underneath the open form (e.g. a list/map selection).
    act(() => { lastMapProps().onSelect(2); });
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(writes).toEqual(["PATCH 1"]));
  });

  it("hides the detail panel while the desktop form is open", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    expect(await screen.findByRole("heading", { name: "Café Modern" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /edit place/i }));
    expect(screen.getByRole("heading", { name: /edit place/i })).toBeInTheDocument();
    // Only the docked form remains: no overlay detail (and so no second left
    // map inset stacked on top of the form's).
    expect(screen.queryByRole("heading", { name: "Café Modern" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit place/i })).not.toBeInTheDocument();
  });

  it("narrow desktop: the search hotkey neither closes the form nor retargets the save", async () => {
    restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    const writes = recordWrites();
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await screen.findByRole("button", { name: /back to list/i });
    await user.click(screen.getByRole("button", { name: /edit place/i }));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(screen.getByRole("heading", { name: /edit place/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(writes).toEqual(["PATCH 1"]));
  });

  it("narrow desktop: hides the add button while editing", async () => {
    restore = stubMediaQueries((q) => q === "(min-width: 769px) and (max-width: 1279px)");
    const user = userEvent.setup();
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await screen.findByRole("button", { name: /back to list/i });
    await user.click(screen.getByRole("button", { name: /edit place/i }));
    expect(screen.getByRole("heading", { name: /edit place/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add place/i })).not.toBeInTheDocument();
  });

  it("hides the add button while adding (only the form's submit remains)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i })); // FAB
    const matches = screen.getAllByRole("button", { name: /add place/i });
    expect(matches).toHaveLength(1);
    expect(matches[0]).toHaveAttribute("type", "submit");
  });
});

describe("AppShell Slice C", () => {
  let restore: (() => void) | null = null;
  afterEach(() => { restore?.(); restore = null; });

  it("shows the category legend only while the sidebar is collapsed (desktop)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    expect(screen.queryByText(/^categories$/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /collapse panel/i }));
    expect(await screen.findByText(/^categories$/i)).toBeInTheDocument();
  });

  it("hides the add button while the overlay detail is open (desktop)", async () => {
    renderWithProviders(<AppShell />, { route: "/?place=1" });
    await screen.findByRole("button", { name: /edit place/i });
    expect(screen.queryByRole("button", { name: /add place/i })).not.toBeInTheDocument();
  });
});

describe("AppShell duplicate check (Task 20)", () => {
  function deferredDuplicateHandler() {
    const resolvers: Array<(id: number | null) => void> = [];
    server.use(
      http.post("/api/pois/check-duplicate", () =>
        new Promise((resolve) => {
          resolvers.push((id) => resolve(HttpResponse.json({ duplicate_id: id })));
        }),
      ),
    );
    return resolvers;
  }
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });

  it("stale duplicate response ignored", async () => {
    const user = userEvent.setup();
    const resolvers = deferredDuplicateHandler();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await user.type(screen.getByLabelText(/latitude/i), "52.37");
    await user.type(screen.getByLabelText(/longitude/i), "4.9");
    await user.type(screen.getByLabelText(/^name$/i), "Dup");
    await user.tab(); // check 1 (older)
    await user.click(screen.getByLabelText(/^name$/i));
    await user.tab(); // check 2 (newer)
    await waitFor(() => expect(resolvers.length).toBe(2));
    await act(async () => { resolvers[1](7); }); // newer: duplicate found
    expect(await screen.findByText(/possible duplicate/i)).toBeInTheDocument();
    await act(async () => { resolvers[0](null); }); // stale "no duplicate" arrives last
    await settle();
    expect(screen.getByText(/possible duplicate/i)).toBeInTheDocument();
  });

  it("a check from a closed form does not show on the next form", async () => {
    const user = userEvent.setup();
    const resolvers = deferredDuplicateHandler();
    renderWithProviders(<AppShell />);
    await screen.findByText("Café Modern");
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await user.type(screen.getByLabelText(/latitude/i), "52.37");
    await user.type(screen.getByLabelText(/longitude/i), "4.9");
    await user.type(screen.getByLabelText(/^name$/i), "Dup");
    await user.tab();
    await waitFor(() => expect(resolvers.length).toBe(1));
    await user.click(screen.getByRole("button", { name: /^close$/i }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await screen.findByLabelText(/^name$/i);
    await act(async () => { resolvers[0](5); });
    await settle();
    expect(screen.queryByText(/possible duplicate/i)).not.toBeInTheDocument();
  });
});
