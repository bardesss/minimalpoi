import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PublicRoutePage from "./PublicRoutePage";
import { ToastProvider } from "../components/Toast";
import { ApiError } from "../api/client";
import type { PublicRouteResponse } from "../api/public";

const getPublicRoute = vi.fn();
const unlockPublicRoute = vi.fn();
const mobile = { value: false };

vi.mock("../lib/useMediaQuery", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/useMediaQuery")>()),
  useIsMobile: () => mobile.value,
}));

vi.mock("../api/public", () => ({
  getPublicRoute: (...args: unknown[]) => getPublicRoute(...args),
  unlockPublicRoute: (...args: unknown[]) => unlockPublicRoute(...args),
}));

vi.mock("../components/routes/RouteMap", () => ({
  default: (props: Record<string, unknown>) => {
    (globalThis as Record<string, unknown>).__publicRouteMapProps = props;
    return <div data-testid="route-map" />;
  },
}));

const openRoute: PublicRouteResponse = {
  locked: false,
  route: {
    name: "Alps Loop",
    start_date: "2026-08-01",
    end_date: "2026-08-05",
    round_trip: false,
    scheduled_end_date: "2026-08-05",
    node_count: 1,
    nodes: [
      {
        id: 1, kind: "stop", position: 1, nights: null,
        name: "Chamonix", lat: 45.9, lng: 6.87, arrive_date: null, depart_date: null,
        inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: "start",
      },
    ],
    legs: [],
    total_distance_m: 0,
    total_duration_s: 0,
    map: { map_tile_url: "", map_tile_attribution: null, default_map_center_lat: 45.9, default_map_center_lng: 6.87, default_map_zoom: 10 },
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}><ToastProvider>
      <MemoryRouter initialEntries={["/s/tok"]}>
        <Routes>
          <Route path="/s/:token" element={<PublicRoutePage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider></QueryClientProvider>,
  );
}

beforeEach(() => {
  getPublicRoute.mockReset();
  unlockPublicRoute.mockReset();
  mobile.value = false;
});

describe("PublicRoutePage", () => {
  it("renders a read-only route with no edit/add controls", async () => {
    getPublicRoute.mockResolvedValue(openRoute);
    renderPage();
    expect(await screen.findByText("Chamonix")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add stop/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add stay/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /remove chamonix/i })).not.toBeInTheDocument();
  });

  it("colours the map by day, matching the itinerary", async () => {
    getPublicRoute.mockResolvedValue(openRoute);
    renderPage();
    await screen.findByText("Chamonix");
    const props = (globalThis as Record<string, unknown>).__publicRouteMapProps as { dayIndexByNode?: Map<number, number> };
    expect(props.dayIndexByNode).toBeInstanceOf(Map);
    expect(props.dayIndexByNode!.size).toBeGreaterThan(0);
    expect(props.dayIndexByNode!.get(1)).toBe(0);
  });

  it("shows a password form when locked and unlocks on submit", async () => {
    getPublicRoute.mockResolvedValue({ locked: true, route: null });
    unlockPublicRoute.mockResolvedValue(openRoute);
    renderPage();
    const input = await screen.findByLabelText(/password/i);
    fireEvent.change(input, { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: /unlock/i }));
    await waitFor(() => expect(unlockPublicRoute).toHaveBeenCalledWith("tok", "secret"));
    expect(await screen.findByText("Chamonix")).toBeInTheDocument();
  });

  it("shows incorrect password on a 401", async () => {
    getPublicRoute.mockResolvedValue({ locked: true, route: null });
    unlockPublicRoute.mockRejectedValue(new ApiError(401, "Unauthorized"));
    renderPage();
    const input = await screen.findByLabelText(/password/i);
    fireEvent.change(input, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: /unlock/i }));
    expect(await screen.findByText(/incorrect password/i)).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription("Incorrect password");
    expect(input).toHaveFocus();
  });

  it("asks for the password before asking the server, and keeps it out of password managers", async () => {
    getPublicRoute.mockResolvedValue({ locked: true, route: null });
    renderPage();
    const input = await screen.findByLabelText(/password/i);
    expect(input).toHaveAttribute("autocomplete", "off");
    fireEvent.click(screen.getByRole("button", { name: /unlock/i }));
    expect(input).toHaveAccessibleDescription("Enter the password");
    expect(unlockPublicRoute).not.toHaveBeenCalled();
  });

  it("lets you try again after too many attempts", async () => {
    getPublicRoute.mockResolvedValue({ locked: true, route: null });
    unlockPublicRoute.mockRejectedValueOnce(new ApiError(429, "slow down")).mockResolvedValue(openRoute);
    renderPage();
    fireEvent.change(await screen.findByLabelText(/password/i), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: /unlock/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts. Wait a while and try again.");
    fireEvent.click(screen.getByRole("button", { name: /unlock/i }));
    expect(await screen.findByText("Chamonix")).toBeInTheDocument();
  });

  it("has the page's own shape while it loads", async () => {
    let answer: (r: PublicRouteResponse) => void = () => {};
    getPublicRoute.mockReturnValue(new Promise<PublicRouteResponse>((resolve) => { answer = resolve; }));
    renderPage();
    expect(screen.getByRole("status", { name: "Loading the route" })).toBeInTheDocument();
    answer(openRoute);
    expect(await screen.findByText("Chamonix")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading the route" })).not.toBeInTheDocument();
  });

  it("offers to try again when the server fails", async () => {
    getPublicRoute.mockRejectedValueOnce(new ApiError(500, "boom")).mockResolvedValue(openRoute);
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load this shared route.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Chamonix")).toBeInTheDocument();
  });

  it("shows a not-found message on a 404", async () => {
    getPublicRoute.mockRejectedValue(new ApiError(404, "Not found"));
    renderPage();
    expect(await screen.findByText(/isn't available/i)).toBeInTheDocument();
  });

  it("stacks the map above the itinerary on mobile", async () => {
    mobile.value = true;
    getPublicRoute.mockResolvedValue(openRoute);
    renderPage();
    await screen.findByText("Chamonix");
    const body = screen.getByTestId("public-route-body");
    expect(body.style.flexDirection).toBe("column");
    const mapBox = screen.getByTestId("public-route-map");
    expect(mapBox.style.height).toBe("50dvh");
    expect(mapBox.style.flex).not.toContain("1 1 0");
    const side = screen.getByTestId("public-route-itinerary");
    expect(side.style.width).toBe("");
    expect(body.firstElementChild).toBe(mapBox);
  });

  it("keeps the side-by-side layout on desktop", async () => {
    getPublicRoute.mockResolvedValue(openRoute);
    renderPage();
    await screen.findByText("Chamonix");
    expect(screen.getByTestId("public-route-body").style.flexDirection).toBe("");
    expect(screen.getByTestId("public-route-itinerary").style.width).toBe("380px");
  });
});

describe("PublicRoutePage stop states", () => {
  const twoDays: PublicRouteResponse = {
    locked: false,
    route: {
      ...openRoute.route!,
      nodes: [
        { ...openRoute.route!.nodes[0], id: 1, role: null, kind: "stay", nights: 1, arrive_date: "2026-08-01", depart_date: "2026-08-02" },
        { ...openRoute.route!.nodes[0], id: 2, role: null, position: 2, name: "Annecy" },
      ],
    },
  };
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 7, 2, 12) }));
  afterEach(() => vi.useRealTimers());

  it("shows the same states on the map as in the itinerary", async () => {
    getPublicRoute.mockResolvedValue(twoDays);
    renderPage();
    expect((await screen.findAllByTestId("stop-plate")).map((p) => p.dataset.state)).toEqual(["now"]);
    const props = (globalThis as Record<string, unknown>).__publicRouteMapProps as { states: Map<number, string>; passedNodeIds: Set<number> };
    expect([...props.states]).toEqual([[1, "done"], [2, "now"]]);
    expect([...props.passedNodeIds]).toEqual([1]);
  });
});
