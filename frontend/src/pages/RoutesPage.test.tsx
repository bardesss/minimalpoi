import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import RoutesPage from "./RoutesPage";
import type { RouteDetail } from "../types/api";
import { ApiError } from "../api/client";
import { ToastProvider } from "../components/Toast";

const createPlanAsync = vi.fn().mockResolvedValue({ id: 5 });
const deleteItem = vi.fn();
const exportRouteMock = vi.fn();
vi.mock("../api/routes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/routes")>()),
  exportRoute: (...a: unknown[]) => exportRouteMock(...a),
}));
const detail: RouteDetail = {
  id: 5, name: "NL trip", start_date: "2026-07-14", end_date: "2026-07-20",
  scheduled_end_date: "2026-07-16", node_count: 0,
  created_by: 1, owner_username: "admin", team_id: 9, team_name: "Ghosts", round_trip: false, can_edit: true,
  nodes: [], legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};
const nonEditorDetail: RouteDetail = { ...detail, can_edit: false };
const routeState: { detail: RouteDetail } = { detail };

vi.mock("../components/routes/RouteMap", () => ({
  default: (props: Record<string, unknown>) => {
    (globalThis as Record<string, unknown>).__routeMapProps = props;
    return null;
  },
}));

vi.mock("../components/SettingsModal", () => ({ default: () => null }));

vi.mock("../components/routes/ShareImageModal", () => ({
  default: () => <div data-testid="share-modal" />,
}));

const addNodeMutate = vi.fn();
/** A query in another state than "answered", for the loading and error tests. */
const queryState: { routes?: object; route?: object } = {};
vi.mock("../queries/useDeletes", () => ({
  useDeleteWithUndo: () => deleteItem,
  useRemoveStop: () => vi.fn(),
}));
vi.mock("../queries/hooks", () => ({
  useRoutes: () => queryState.routes ?? ({ data: [{ id: 5, name: "NL trip", start_date: "2026-07-14", end_date: "2026-07-20", scheduled_end_date: "2026-07-16", node_count: 3, stop_count: 1, created_by: 1, owner_username: "admin", team_id: 3, team_name: "Crew" }], isLoading: false }),
  useRoute: () => queryState.route ?? ({ data: routeState.detail, isLoading: false }),
  // Weather is off in this fixture's settings, so the query never runs: the
  // inert shape keeps these tests on the no-forecast path.
  useRouteWeather: () => ({ data: undefined }),
  useSettings: () => ({ data: { map_tile_url: "", default_map_center_lat: 52, default_map_center_lng: 4, default_map_zoom: 11, routes_enabled: true } }),
  useTeams: () => ({ data: [{ id: 3, name: "Crew", created_by: 1, member_ids: [1] }] }),
  useCreateRoutePlan: () => ({ mutateAsync: createPlanAsync, isPending: false }),
  useUpdateRoutePlan: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSearchPlaces: () => ({ mutateAsync: vi.fn() }),
  usePlaceDraft: () => ({ mutateAsync: vi.fn() }),
  useCreatePoi: () => ({ mutateAsync: vi.fn() }),
  useAddNode: () => ({ mutate: addNodeMutate, isPending: false }),
  useUpdateNode: () => ({ mutate: vi.fn(), isPending: false }),
  usePois: () => ({ data: [] }),
  useCategories: () => ({ data: [] }),
  useUploadRouteAttachment: () => ({ mutate: vi.fn(), isPending: false }),
  useVersion: () => ({ data: { update_available: false } }),
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, username: "admin", role: "admin" }, signOut: vi.fn() }),
}));

vi.mock("../queries/useRouteEvents", () => ({ useRouteEvents: () => {} }));

beforeEach(() => {
  routeState.detail = detail;
  delete queryState.routes;
  delete queryState.route;
  createPlanAsync.mockClear();
  deleteItem.mockClear();
});

function renderPage(initialEntries: string[] = ["/routes"]) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/routes" element={<RoutesPage />} />
          <Route path="/routes/:id" element={<RoutesPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

/** Open the New route modal and set the required start place as an ad-hoc point. */
function openModalWithStart(name: string, start: string) {
  fireEvent.click(screen.getByRole("button", { name: /new route/i }));
  fireEvent.change(screen.getByLabelText(/route name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: start } });
  fireEvent.click(screen.getByRole("button", { name: /set start place/i }));
  fireEvent.click(screen.getByRole("button", { name: /enter coordinates/i }));
  fireEvent.change(screen.getByLabelText(/point name/i), { target: { value: "Chamonix" } });
  fireEvent.change(screen.getByLabelText(/^latitude$/i), { target: { value: "45.9" } });
  fireEvent.change(screen.getByLabelText(/^longitude$/i), { target: { value: "6.87" } });
  fireEvent.click(screen.getByRole("button", { name: /add point/i }));
}

describe("RoutesPage", () => {
  it("lists routes and opens the timeline on select", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    expect(await screen.findByText("Itinerary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add stay/i })).toBeInTheDocument();
  });

  it("counts the stops without the start and end", () => {
    renderPage();
    expect(screen.getByRole("button", { name: /NL trip/i })).toHaveTextContent("· 1 stop ·");
  });

  it("creates a route with a required start place, round trip by default", async () => {
    renderPage();
    openModalWithStart("Alps", "2026-08-01");
    fireEvent.click(screen.getByRole("button", { name: /create route/i }));
    await waitFor(() => expect(createPlanAsync).toHaveBeenCalledWith({
      route: { name: "Alps", start_date: "2026-08-01" },
      start: { kind: "stop", role: "start", name: "Chamonix", lat: 45.9, lng: 6.87, nights: null },
      end: null,
    }));
  });

  it("requires a start place before the route can be created", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /new route/i }));
    fireEvent.change(screen.getByLabelText(/route name/i), { target: { value: "Alps" } });
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: "2026-08-01" } });
    fireEvent.click(screen.getByRole("button", { name: /create route/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a start place");
    expect(createPlanAsync).not.toHaveBeenCalled();
  });

  it("adds a custom end place when round trip is unchecked", async () => {
    renderPage();
    openModalWithStart("Alps", "2026-08-01");
    fireEvent.click(screen.getByLabelText(/round trip/i)); // uncheck
    fireEvent.click(screen.getByRole("button", { name: /set end place/i }));
    fireEvent.click(screen.getByRole("button", { name: /enter coordinates/i }));
    fireEvent.change(screen.getByLabelText(/point name/i), { target: { value: "Nice" } });
    fireEvent.change(screen.getByLabelText(/^latitude$/i), { target: { value: "43.7" } });
    fireEvent.change(screen.getByLabelText(/^longitude$/i), { target: { value: "7.26" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    fireEvent.click(screen.getByRole("button", { name: /create route/i }));
    await waitFor(() => expect(createPlanAsync).toHaveBeenCalledWith(expect.objectContaining({
      end: { kind: "stop", role: "end", name: "Nice", lat: 43.7, lng: 7.26, nights: null },
    })));
  });

  it("shows planned end date with the scheduled hint when they differ", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    expect(await screen.findByText(/Jul 14.*Jul 20, 2026|Jul 14.*20, 2026/)).toBeInTheDocument();   // planned range
    expect(screen.getByText(/scheduled:\s*Thu, Jul 16, 2026/i)).toBeInTheDocument();
  });

  it("opens the route form modal in edit mode from the Edit button", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^edit$/i }));
    expect(screen.getByText(/edit route/i)).toBeInTheDocument();
    expect((screen.getByLabelText(/route name/i) as HTMLInputElement).value).toBe("NL trip");
  });

  it("deletes a route after confirm", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    fireEvent.click(await screen.findByRole("button", { name: /delete route/i }));
    const bar = screen.getByRole("group", { name: "Delete NL trip?" });
    expect(bar).toHaveAccessibleDescription(/Your saved places stay\.$/);
    expect(deleteItem).not.toHaveBeenCalled();
    fireEvent.click(within(bar).getByRole("button", { name: "Delete route" }));
    expect(deleteItem).toHaveBeenCalledWith({ kind: "route", id: 5, name: "NL trip" });
    expect(await screen.findByRole("button", { name: /new route/i })).toBeInTheDocument();
  });

  it("assigns a team when creating a route", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /new route/i }));
    fireEvent.change(screen.getByLabelText(/route name/i), { target: { value: "Alps" } });
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/team \(optional\)/i), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /set start place/i }));
    fireEvent.click(screen.getByRole("button", { name: /enter coordinates/i }));
    fireEvent.change(screen.getByLabelText(/point name/i), { target: { value: "Chamonix" } });
    fireEvent.change(screen.getByLabelText(/^latitude$/i), { target: { value: "45.9" } });
    fireEvent.change(screen.getByLabelText(/^longitude$/i), { target: { value: "6.87" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    fireEvent.click(screen.getByRole("button", { name: /create route/i }));
    await waitFor(() =>
      expect(createPlanAsync).toHaveBeenCalledWith(expect.objectContaining({
        route: { name: "Alps", start_date: "2026-08-01", team_id: 3 },
      })),
    );
  });

  it("shows the team badge on a route", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    expect(await screen.findAllByText(/Ghosts/)).not.toHaveLength(0);
  });

  it("puts the title on its own full-width row above the actions", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    const title = await screen.findByRole("heading", { name: "NL trip" });
    const share = screen.getByRole("button", { name: /share/i });
    // The title block is not a flex sibling of the actions any more: the actions come after it in its own row.
    expect(title.closest("[data-testid=route-title-block]")).not.toBeNull();
    expect(share.closest("[data-testid=route-title-block]")).toBeNull();
  });

  it("groups export and sharing in one Share menu", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    await userEvent.click(await screen.findByRole("button", { name: /share/i }));
    const menu = screen.getByRole("menu", { name: /share route/i });
    for (const name of [/export geojson/i, /export gpx/i, /export kml/i]) {
      expect(within(menu).getByRole("menuitem", { name })).toBeInTheDocument();
    }
  });

  it("export failure shows toast", async () => {
    exportRouteMock.mockRejectedValue(new ApiError(429, "Too many requests"));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    await userEvent.click(await screen.findByRole("button", { name: /share/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /export gpx/i }));
    expect(await screen.findByText("Too many requests")).toBeInTheDocument();
  });

  it("offers Public link to editors only", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    await userEvent.click(await screen.findByRole("button", { name: /share/i }));
    const menu = screen.getByRole("menu", { name: /share route/i });
    expect(within(menu).getByRole("menuitem", { name: /public link/i })).toBeInTheDocument();
  });

  it("hides Public link and Edit from non-editors, and opens Share rightward", async () => {
    routeState.detail = nonEditorDetail;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    await userEvent.click(await screen.findByRole("button", { name: /share/i }));
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    const menu = screen.getByRole("menu", { name: /share route/i });
    expect(within(menu).queryByRole("menuitem", { name: /public link/i })).not.toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /export gpx/i })).toBeInTheDocument();
    // With no Edit button before it the trigger sits at the sidebar's left
    // edge, so the menu must hang from its left edge to stay visible.
    expect(menu.style.left).toBe("0px");
  });

  it("leaves Share image out of the menu for a route with no stops", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    await userEvent.click(await screen.findByRole("button", { name: /share/i }));
    const menu = screen.getByRole("menu", { name: /share route/i });
    expect(within(menu).queryByRole("menuitem", { name: /share image/i })).not.toBeInTheDocument();
  });

  it("edit route modal offers the caller's teams to reassign", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /NL trip/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^edit$/i }));
    const select = screen.getByLabelText(/team \(optional\)/i) as HTMLSelectElement;
    expect(within(select).getByRole("option", { name: "Crew" })).toBeInTheDocument();
  });

  it("shows the detail view when the URL carries a route id", () => {
    renderPage(["/routes/5"]);
    expect(screen.getByRole("button", { name: /all routes/i })).toBeInTheDocument();
  });

  it("navigates back to the list when the back button is clicked", async () => {
    renderPage(["/routes/5"]);
    await userEvent.click(screen.getByRole("button", { name: /all routes/i }));
    expect(screen.queryByRole("button", { name: /all routes/i })).not.toBeInTheDocument();
  });

  it("says on the map which day a place goes into, and after adding which stop it became", async () => {
    const node = { id: 1, kind: "stay", role: null, position: 1, nights: 2, notes: null, poi_id: null, name: "Hotel X", lat: 52, lng: 4, arrive_date: "2026-07-14", depart_date: "2026-07-16", inbound_distance_m: null, inbound_duration_s: null } as const;
    routeState.detail = { ...detail, nodes: [node] };
    renderPage(["/routes/5"]);
    await screen.findByRole("button", { name: /all routes/i });
    const p = (globalThis as Record<string, unknown>).__routeMapProps as { addNote: (poi: unknown) => string; onAddNode: (id: number, kind: string) => void };
    expect(p.addNote({ id: 7, lat: 53, lng: 5 })).toMatch(/^Goes into \D+16/);

    addNodeMutate.mockImplementation((_body, opts) => opts.onSuccess({
      ...routeState.detail, nodes: [node, { ...node, id: 2, kind: "stop", position: 2, nights: null, name: "Ortisei", arrive_date: null, depart_date: null }],
    }));
    act(() => p.onAddNode(7, "stop"));
    expect(await screen.findByText(/^Added Ortisei to .*16.* as stop 2$/)).toBeInTheDocument();
  });

  it("passes a POI lookup and an open-POI callback to RouteMap", async () => {
    renderPage(["/routes/5"]);
    await screen.findByRole("button", { name: /all routes/i });
    const p = (globalThis as Record<string, unknown>).__routeMapProps as Record<string, unknown>;
    expect(typeof p.onOpenPoi).toBe("function");
    expect(p.poiById).toBeTypeOf("object");
  });
});

describe("RoutesPage while loading and after an error", () => {
  const at = (path: string) => render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/routes" element={<RoutesPage />} /><Route path="/routes/:id" element={<RoutesPage />} /></Routes>
      </MemoryRouter>
    </ToastProvider>,
  );

  it("shows rows for the list, and does not say there are no routes", () => {
    queryState.routes = { data: undefined, refetch: vi.fn() };
    at("/routes");
    expect(screen.getByRole("status")).toHaveTextContent("Loading your routes");
    expect(screen.queryByText(/no routes yet/i)).not.toBeInTheDocument();
  });

  it("offers to try the list again", () => {
    const refetch = vi.fn();
    queryState.routes = { data: undefined, isError: true, refetch };
    at("/routes");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your routes.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("shows a route's own shape while it loads", () => {
    queryState.route = { data: undefined, refetch: vi.fn() };
    at("/routes/5");
    expect(screen.getByRole("status")).toHaveTextContent("Loading the route");
  });

  it("tells a route that is gone from one that could not be loaded", () => {
    queryState.route = { data: undefined, isError: true, error: new ApiError(404, "Not found"), refetch: vi.fn() };
    const { unmount } = at("/routes/5");
    expect(screen.getByRole("alert")).toHaveTextContent("This route doesn't exist, or it isn't shared with you.");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    unmount();
    queryState.route = { data: undefined, isError: true, error: new ApiError(500, "boom"), refetch: vi.fn() };
    at("/routes/5");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the route.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

it("opens a new route in the place of its form, so one Back goes to the list", async () => {
  window.history.pushState(null, "", "/routes");
  render(
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/routes" element={<RoutesPage />} />
          <Route path="/routes/:id" element={<RoutesPage />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>,
  );
  const settle = () => act(() => new Promise((done) => { setTimeout(done, 50); }));
  openModalWithStart("Alps", "2026-07-14");
  await settle();
  fireEvent.click(screen.getByRole("button", { name: /create route/i }));
  await waitFor(() => expect(window.location.pathname).toBe("/routes/5"));
  await settle();
  expect(window.location.pathname).toBe("/routes/5");
  act(() => window.history.back());
  await settle();
  expect(window.location.pathname).toBe("/routes");
  expect(screen.getByRole("button", { name: /new route/i })).toBeInTheDocument();
});

it("drops the mark of a stop when a day is chosen", async () => {
  const node = { id: 7, kind: "stop", position: 1, nights: null, notes: null, poi_id: null, name: "Urk", lat: 1, lng: 1, arrive_date: "2099-07-14", depart_date: "2099-07-14", inbound_distance_m: null, inbound_duration_s: null, role: null } as const;
  routeState.detail = { ...detail, start_date: "2099-07-14", end_date: "2099-07-15", scheduled_end_date: "2099-07-15", nodes: [node] };
  renderPage(["/routes/5"]);
  const marked = () => ((globalThis as Record<string, unknown>).__routeMapProps as { highlightNodeId: number | null }).highlightNodeId;
  fireEvent.mouseEnter(screen.getByText("Urk", { selector: '[data-testid="stop-name"]' }));
  expect(marked()).toBe(7);
  fireEvent.click(screen.getAllByTestId("day-tab")[0]);
  expect(marked()).toBeNull();
});
