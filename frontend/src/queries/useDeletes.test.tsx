import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server, samplePois } from "../test/msw";
import { renderWithProviders } from "../test/utils";
import type { RouteDetail, RouteNode } from "../types/api";
import { itineraryDays } from "../lib/routeDays";
import { dropDeletes, flushDeletes } from "../lib/pendingDeletes";
import { useAuth } from "../auth/AuthContext";
import { usePois, useRoute, useRoutes } from "./hooks";
import { useDeleteWithUndo, useRemoveStop } from "./useDeletes";

const node = (id: number, over: Partial<RouteNode> = {}): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `Stop ${id}`, lat: id, lng: id,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null, ...over,
});
const file = { id: 3, route_id: 5, node_id: 1, filename: "hotel.pdf", content_type: "application/pdf", size: 1, uploaded_by: 1, uploaded_at: "" };
const route = (nodes: RouteNode[] = [node(1), node(2)]): RouteDetail => ({
  id: 5, name: "Alps", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-14", node_count: nodes.length,
  created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes, legs: [], attachments: [file], total_distance_m: 0, total_duration_s: 0,
});

/** What the server was asked, in order, and the state it answers from. */
let log: string[];
let gone: Set<string>;
let deleteAnswer: () => Response;

function Page() {
  const remove = useDeleteWithUndo();
  const removeStop = useRemoveStop(5);
  const { signOut } = useAuth();
  const pois = usePois();
  const routes = useRoutes();
  const detail = useRoute(5);
  return (
    <div>
      {pois.data?.map((p) => <p key={p.id}>{p.name}</p>)}
      {routes.data?.map((r) => <p key={r.id}>{r.name}</p>)}
      {detail.data?.attachments.map((a) => <p key={a.id}>{a.filename}</p>)}
      <ol>{detail.data?.nodes.map((n) => <li key={n.id}>{n.name}</li>)}</ol>
      <button onClick={() => remove({ kind: "poi", id: 1, name: "Café Modern" })}>delete place</button>
      <button onClick={() => remove({ kind: "route", id: 5, name: "Alps" })}>delete route</button>
      <button onClick={() => remove({ kind: "attachment", id: 3, routeId: 5, name: "hotel.pdf" })}>delete file</button>
      <button onClick={() => detail.data && removeStop(detail.data.nodes[0])}>remove first stop</button>
      <button onClick={() => { void pois.refetch(); void routes.refetch(); void detail.refetch(); }}>refetch</button>
      <button onClick={() => void signOut()}>sign out</button>
    </div>
  );
}

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const isDelete = (line: string) => line.startsWith("DELETE");

beforeEach(() => {
  // Real time keeps running underneath, so MSW and findBy still work.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  log = [];
  gone = new Set();
  deleteAnswer = () => new HttpResponse(null, { status: 204 });
  const del = (what: string) => () => {
    log.push(`DELETE ${what}`);
    const answer = deleteAnswer();
    if (answer.ok) gone.add(what);
    return answer;
  };
  server.use(
    http.get("/api/pois", () => { log.push("GET pois"); return HttpResponse.json(samplePois.filter((p) => !(p.id === 1 && gone.has("place")))); }),
    http.get("/api/routes", () => HttpResponse.json(gone.has("route") ? [] : [{ ...route(), stop_count: 2 }])),
    http.get("/api/routes/5", () => HttpResponse.json({ ...route(), attachments: gone.has("file") ? [] : [file] })),
    http.delete("/api/pois/1", del("place")),
    http.delete("/api/routes/5", del("route")),
    http.delete("/api/routes/5/attachments/3", del("file")),
    http.post("/api/auth/logout", () => { log.push("POST logout"); return HttpResponse.json({ status: "ok" }); }),
  );
});
afterEach(() => { act(() => dropDeletes()); vi.useRealTimers(); });

describe.each([
  ["place", "Café Modern"],
  ["route", "Alps"],
  ["file", "hotel.pdf"],
])("deleting a %s", (what, name) => {
  async function start() {
    renderWithProviders(<Page />);
    await screen.findByText(name);
    await press(`delete ${what}`);
  }

  it("hides it at once, asks the server after 8 seconds, once", async () => {
    await start();
    expect(screen.queryByText(name)).not.toBeInTheDocument();
    expect(screen.getByText(`Deleted ${name}`)).toBeInTheDocument();
    await pass(7000);
    expect(log.filter(isDelete)).toEqual([]);
    await pass(1500);
    await waitFor(() => expect(log.filter(isDelete)).toEqual([`DELETE ${what}`]));
    await pass(20000);
    expect(log.filter(isDelete)).toHaveLength(1);
    expect(screen.queryByText(name)).not.toBeInTheDocument();
  });

  it("comes back with Undo, without asking the server", async () => {
    await start();
    await press("Undo");
    expect(screen.getByText(name)).toBeInTheDocument();
    await pass(60000);
    expect(log.filter(isDelete)).toEqual([]);
  });

  it("stays hidden when the lists are fetched again", async () => {
    await start();
    await press("refetch");
    await pass(500);
    expect(screen.queryByText(name)).not.toBeInTheDocument();
  });

  it("comes back with an error when the server refuses", async () => {
    deleteAnswer = () => HttpResponse.json({ detail: "Not allowed" }, { status: 500 });
    await start();
    await pass(8500);
    expect(await screen.findByText(`Couldn't delete ${name}: Not allowed`)).toBeInTheDocument();
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it("comes back with an error when the connection is gone", async () => {
    deleteAnswer = () => HttpResponse.error();
    await start();
    await pass(8500);
    expect(await screen.findByText(`Couldn't delete ${name}. Check your connection and try again.`)).toBeInTheDocument();
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it("counts as done when someone else deleted it first", async () => {
    deleteAnswer = () => { gone.add(what); return HttpResponse.json({ detail: "Not found" }, { status: 404 }); };
    await start();
    await pass(8500);
    await waitFor(() => expect(log.filter(isDelete)).toHaveLength(1));
    await pass(500);
    expect(screen.queryByText(/couldn't delete/i)).not.toBeInTheDocument();
    expect(screen.queryByText(name)).not.toBeInTheDocument();
  });
});

describe("deleting a route whose files change", () => {
  /** Answers like the backend: 409 when there is a file the request does not list. */
  function serveRoute() {
    const state = { files: [file], known: [] as (string | null)[] };
    server.use(
      http.get("/api/routes/5", () => HttpResponse.json({ ...route(), attachments: state.files })),
      http.delete("/api/routes/5", ({ request }) => {
        const raw = new URL(request.url).searchParams.get("known_files");
        state.known.push(raw);
        const ids = raw?.split(",").map(Number) ?? [];
        if (state.files.some((f) => !ids.includes(f.id))) return HttpResponse.json({ detail: "It has a file you have not seen yet." }, { status: 409 });
        gone.add("route");
        return new HttpResponse(null, { status: 204 });
      }),
    );
    return state;
  }

  it("comes back when a teammate added one during the undo time, with that file in it", async () => {
    const state = serveRoute();
    renderWithProviders(<Page />);
    await screen.findByText("hotel.pdf");
    await press("delete route");
    state.files = [file, { ...file, id: 4, filename: "ticket.pdf" }];
    await press("refetch"); // Seeing it later is not the same as agreeing to lose it.
    await pass(8500);
    expect(await screen.findByText("Couldn't delete Alps: It has a file you have not seen yet.")).toBeInTheDocument();
    expect(state.known).toEqual(["3"]);
    expect(screen.getByText("Alps")).toBeInTheDocument();
    expect(await screen.findByText("ticket.pdf")).toBeInTheDocument();
  });

  it("is not held up by a file whose own delete is still pending", async () => {
    const state = serveRoute();
    renderWithProviders(<Page />);
    await screen.findByText("hotel.pdf");
    await press("delete file");
    await press("delete route");
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    await waitFor(() => expect(state.known).toEqual(["3"]));
    await waitFor(() => expect(gone.has("route")).toBe(true));
  });
});

describe("pending deletes when the page or the session ends", () => {
  it("are sent when the page closes, and the toast goes", async () => {
    renderWithProviders(<Page />);
    await screen.findByText("Café Modern");
    await press("delete place");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(fetchSpy).toHaveBeenCalledWith("/api/pois/1", expect.objectContaining({ method: "DELETE", keepalive: true }));
    fetchSpy.mockRestore();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    await waitFor(() => expect(log.filter(isDelete)).toHaveLength(1));
    await pass(20000);
    expect(log.filter(isDelete)).toHaveLength(1);
  });

  it("are sent before the logout request", async () => {
    renderWithProviders(<Page />);
    await screen.findByText("Café Modern");
    await press("delete place");
    await press("sign out");
    await waitFor(() => expect(log).toContain("POST logout"));
    expect(log.filter((l) => !l.startsWith("GET"))).toEqual(["DELETE place", "POST logout"]);
  });

  it("are dropped when the session is gone, so the next user cannot send them", async () => {
    renderWithProviders(<Page />);
    await screen.findByText("Café Modern");
    await press("delete place");
    server.use(http.get("/api/pois", () => HttpResponse.json({ detail: "Not authenticated" }, { status: 401 })));
    await press("refetch");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument());
    await pass(20000);
    expect(log.filter(isDelete)).toEqual([]);
  });

  it("wait for a delete that is already on its way", async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    server.use(http.delete("/api/pois/1", async () => { await held; log.push("DELETE place"); return new HttpResponse(null, { status: 204 }); }));
    renderWithProviders(<Page />);
    await screen.findByText("Café Modern");
    await press("delete place");
    await pass(8500);
    let flushed = false;
    const done = flushDeletes().then(() => { flushed = true; });
    await pass(100);
    expect(flushed).toBe(false);
    await act(async () => { answer(); await done; });
    expect(log.filter(isDelete)).toHaveLength(1);
  });
});

describe("removing a stop", () => {
  /** Answers like the backend: an unknown place is a 400, a known one sets the name. */
  function serveRoute(nodes: RouteNode[], places: Record<number, string> = {}) {
    let now = nodes;
    const bodies: Record<string, unknown>[] = [];
    const answer = () => HttpResponse.json({ ...route(now), attachments: [] });
    server.use(
      http.get("/api/routes/5", answer),
      http.delete("/api/routes/5/nodes/:id", ({ params }) => { now = now.filter((n) => n.id !== Number(params.id)); return answer(); }),
      http.post("/api/routes/5/nodes", async ({ request }) => {
        const body = (await request.json()) as Partial<RouteNode>;
        bodies.push(body);
        if (body.poi_id != null && !places[body.poi_id]) return HttpResponse.json({ detail: "Unknown poi_id" }, { status: 400 });
        const name = body.poi_id != null ? places[body.poi_id] : body.name!;
        now = [...now, node(99, { ...body, name })].sort((a, b) => a.position - b.position);
        return answer();
      }),
      http.patch("/api/routes/5/nodes/99", async ({ request }) => {
        const body = (await request.json()) as Partial<RouteNode>;
        now = now.map((n) => (n.id === 99 ? { ...n, ...body } : n));
        return answer();
      }),
    );
    return { bodies, teammate: (change: (nodes: RouteNode[]) => RouteNode[]) => { now = change(now); } };
  }
  const names = () => screen.getAllByRole("listitem").map((li) => li.textContent);

  async function removeFirst() {
    renderWithProviders(<Page />);
    await waitFor(() => expect(screen.queryAllByRole("listitem").length).toBeGreaterThan(0));
    await press("remove first stop");
    await screen.findByText(/^Removed stop 1/);
  }

  it("says what was renumbered, and Undo adds it again in its place", async () => {
    const { bodies } = serveRoute([node(1, { notes: "late", day_offset: 0 }), node(2)]);
    await removeFirst();
    expect(screen.getByText("Removed stop 1, Stop 1. Stop 2 is now 1.")).toBeInTheDocument();
    expect(names()).toEqual(["Stop 2"]);
    await press("Undo");
    await waitFor(() => expect(names()).toEqual(["Stop 1", "Stop 2"]));
    expect(bodies).toEqual([{ kind: "stop", name: "Stop 1", lat: 1, lng: 1, nights: null, notes: "late", day_offset: 0, position: 1 }]);
  });

  it("keeps the place link and the name it had in the route", async () => {
    serveRoute([node(1, { poi_id: 7, name: "Our hotel" }), node(2)], { 7: "Hotel Zoku" });
    await removeFirst();
    await press("Undo");
    await waitFor(() => expect(names()).toEqual(["Our hotel", "Stop 2"]));
  });

  it("comes back as a plain point when the place is gone", async () => {
    const { bodies } = serveRoute([node(1, { poi_id: 7, name: "Our hotel" }), node(2)]);
    await removeFirst();
    await press("Undo");
    await waitFor(() => expect(names()).toEqual(["Our hotel", "Stop 2"]));
    expect(bodies[1]).toMatchObject({ name: "Our hotel", lat: 1, lng: 1 });
    expect(bodies[1]).not.toHaveProperty("poi_id");
  });

  it("goes right after a stop a teammate put in its place", async () => {
    const { teammate } = serveRoute([node(1), node(2)]);
    await removeFirst();
    teammate((now) => [node(50, { position: 1, name: "Theirs" }), ...now]);
    await press("refetch");
    await waitFor(() => expect(names()).toEqual(["Theirs", "Stop 2"]));
    await press("Undo");
    await waitFor(() => expect(names()).toEqual(["Theirs", "Stop 1", "Stop 2"]));
  });

  it.each([["first", 1], ["last", 2]])("has the drives from the start and to the end in the day totals again after Undo of the %s stop", async (_, id) => {
    // Like the backend, the fake works out the legs again for every answer.
    let now = [node(10, { role: "start", position: 1 }), node(1, { lat: 12 }), node(2, { lat: 3 }), node(20, { role: "end", position: 1, lat: 9 })];
    const answer = () => {
      const legs = now.slice(1).map((to, i) => ({
        id: i, from_node_id: now[i].id, to_node_id: to.id, distance_m: Math.abs(to.lat - now[i].lat) * 1000, duration_s: 60, geometry: null, source: "estimate",
      }));
      return HttpResponse.json({ ...route(now), attachments: [], legs });
    };
    server.use(
      http.get("/api/routes/5", answer),
      http.delete("/api/routes/5/nodes/:id", ({ params }) => { now = now.filter((n) => n.id !== Number(params.id)); return answer(); }),
      http.post("/api/routes/5/nodes", async ({ request }) => {
        const added = node(id * 100, (await request.json()) as Partial<RouteNode>);
        const middle = [...now.slice(1, -1), added].sort((a, b) => a.position - b.position);
        now = [now[0], ...middle, now[now.length - 1]];
        return answer();
      }),
    );
    function Days() {
      const detail = useRoute(5).data;
      const removeStop = useRemoveStop(5);
      if (!detail) return null;
      return (
        <>
          <p data-testid="km">{itineraryDays(detail).map((d) => d.driving_distance_m / 1000).join(" + ")}</p>
          <button onClick={() => void removeStop(detail.nodes.find((n) => n.id === id)!)}>remove it</button>
        </>
      );
    }
    renderWithProviders(<Days />);
    const before = (await screen.findByTestId("km")).textContent;
    expect(before).toBe("17"); // 10 to 12, 12 to 3, 3 to 9
    await press("remove it");
    await waitFor(() => expect(screen.getByTestId("km")).not.toHaveTextContent(/^17$/));
    await press("Undo");
    await waitFor(() => expect(screen.getByTestId("km")).toHaveTextContent(/^17$/));
  });

  it("leaves the focus with someone who is typing by the time the server answers", async () => {
    serveRoute([node(1), node(2)]);
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    server.use(http.delete("/api/routes/5/nodes/1", async () => { await held; return HttpResponse.json(route([node(2)])); }));
    renderWithProviders(<><Page /><input aria-label="Search" /></>);
    await waitFor(() => expect(screen.queryAllByRole("listitem")).toHaveLength(2));
    await press("remove first stop");
    await userEvent.type(screen.getByLabelText("Search"), "hotel");
    answer();
    await screen.findByText(/^Removed stop 1/);
    expect(screen.getByLabelText("Search")).toHaveFocus();
  });

  it("finishes the pending delete of its file first, and can itself be undone", async () => {
    const { bodies } = serveRoute([node(1), node(2)]);
    let files = [file];
    server.use(
      http.get("/api/routes/5", () => HttpResponse.json({ ...route(), attachments: files })),
      http.delete("/api/routes/5/attachments/3", () => { files = []; log.push("DELETE file"); return new HttpResponse(null, { status: 204 }); }),
      http.delete("/api/routes/5/nodes/1", () => { log.push("DELETE stop"); return HttpResponse.json({ ...route([node(2)]), attachments: [] }); }),
    );
    renderWithProviders(<Page />);
    await screen.findByText("hotel.pdf");
    await press("delete file");
    await press("remove first stop");
    await screen.findByText(/^Removed stop 1/);
    expect(log.filter(isDelete)).toEqual(["DELETE file", "DELETE stop"]);
    expect(screen.queryByText("Deleted hotel.pdf")).not.toBeInTheDocument();
    await press("Undo");
    await waitFor(() => expect(bodies).toHaveLength(1));
  });

  it("stays when the pending delete of its file is refused", async () => {
    serveRoute([node(1), node(2)]);
    server.use(
      http.get("/api/routes/5", () => HttpResponse.json(route())),
      http.delete("/api/routes/5/attachments/3", () => HttpResponse.json({ detail: "Not allowed" }, { status: 403 })),
    );
    renderWithProviders(<Page />);
    await screen.findByText("hotel.pdf");
    await press("delete file");
    await press("remove first stop");
    expect(await screen.findByText("Couldn't delete hotel.pdf: Not allowed")).toBeInTheDocument();
    expect(await screen.findByText("hotel.pdf")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
  });

  it("takes its Undo away at logout", async () => {
    serveRoute([node(1), node(2)]);
    await removeFirst();
    await press("sign out");
    await waitFor(() => expect(log).toContain("POST logout"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument());
  });

  it("says it is back when only its own name could not be", async () => {
    serveRoute([node(1, { poi_id: 7, name: "Our hotel" }), node(2)], { 7: "Hotel Zoku" });
    await removeFirst();
    server.use(http.patch("/api/routes/5/nodes/99", () => HttpResponse.json({ detail: "Busy" }, { status: 500 })));
    await press("Undo");
    expect(await screen.findByText("Hotel Zoku is back, but couldn't be named Our hotel again: Busy")).toBeInTheDocument();
  });

  it("says so when the route is gone", async () => {
    serveRoute([node(1), node(2)]);
    await removeFirst();
    server.use(http.post("/api/routes/5/nodes", () => HttpResponse.json({ detail: "Not found" }, { status: 404 })));
    await press("Undo");
    expect(await screen.findByText("Couldn't restore Stop 1: Not found")).toBeInTheDocument();
  });

  it("says so when the server refuses the removal", async () => {
    serveRoute([node(1), node(2)]);
    server.use(http.delete("/api/routes/5/nodes/1", () => HttpResponse.json({ detail: "Not allowed" }, { status: 403 })));
    renderWithProviders(<Page />);
    await waitFor(() => expect(screen.queryAllByRole("listitem")).toHaveLength(2));
    await press("remove first stop");
    expect(await screen.findByText("Couldn't remove Stop 1: Not allowed")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
  });
});
