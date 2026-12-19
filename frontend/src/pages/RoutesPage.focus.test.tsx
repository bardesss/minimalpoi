import { beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "../test/utils";
import { server } from "../test/msw";
import type { RouteAttachment, RouteDetail, RouteNode } from "../types/api";
import RoutesPage from "./RoutesPage";

vi.mock("../components/routes/RouteMap", () => ({ default: () => null }));
vi.mock("../queries/useRouteEvents", () => ({ useRouteEvents: () => {} }));

const node = (id: number): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `Stop ${id}`, lat: id, lng: id,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: 0, role: null,
});
const file = (id: number, nodeId: number): RouteAttachment => ({ id, route_id: 5, node_id: nodeId, filename: `file${id}.pdf`, content_type: "application/pdf", size: 1, uploaded_by: 1, uploaded_at: "" });

let nodes: RouteNode[];
let files: RouteAttachment[];

beforeEach(() => {
  nodes = [node(1), node(2), node(3)];
  files = [];
  const route = (): RouteDetail => ({
    id: 5, name: "Alps", start_date: "2099-07-14", end_date: null, scheduled_end_date: "2099-07-14", node_count: nodes.length,
    created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: true,
    nodes, legs: [], attachments: files, total_distance_m: 0, total_duration_s: 0,
  });
  server.use(
    http.get("/api/routes", () => HttpResponse.json([{ ...route(), stop_count: nodes.length }])),
    http.get("/api/routes/5", () => HttpResponse.json(route())),
    http.delete("/api/routes/5/nodes/:id", ({ params }) => {
      nodes = nodes.filter((n) => n.id !== Number(params.id));
      files = files.filter((f) => f.node_id !== Number(params.id));
      return HttpResponse.json(route());
    }),
    http.post("/api/routes/5/nodes", async ({ request }) => {
      nodes = [...nodes, { ...node(99), ...((await request.json()) as Partial<RouteNode>) }].sort((a, b) => a.position - b.position);
      return HttpResponse.json(route());
    }),
    http.delete("/api/routes/5", () => new HttpResponse(null, { status: 204 })),
  );
});

const open = () => renderWithProviders(
  <Routes>
    <Route path="/routes" element={<RoutesPage />} />
    <Route path="/routes/:id" element={<RoutesPage />} />
  </Routes>,
  { route: "/routes/5" },
);
async function press(name: string | RegExp, role = "button") {
  (await screen.findByRole(role, { name })).focus();
  await userEvent.keyboard("{Enter}");
}
const undo = async () => {
  const button = await screen.findByRole("button", { name: "Undo" });
  await waitFor(() => expect(button).toHaveFocus());
  await userEvent.keyboard("{Enter}");
};

describe("the focus after Undo", () => {
  it("goes to the route that came back", async () => {
    open();
    await press("Delete route");
    screen.getAllByRole("button", { name: "Delete route" })[1].focus();
    await userEvent.keyboard("{Enter}");
    await undo();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Alps/ })).toHaveFocus());
  });

  it("goes to the stop that came back", async () => {
    open();
    await press("More actions for Stop 2");
    await userEvent.keyboard("{End}{Enter}");
    await undo();
    await waitFor(() => expect(screen.getByRole("button", { name: "More actions for Stop 2" })).toHaveFocus());
  });

  it("goes to the itinerary when the stop could not come back", async () => {
    server.use(http.post("/api/routes/5/nodes", () => HttpResponse.json({ detail: "Not found" }, { status: 404 })));
    open();
    await press("More actions for Stop 2");
    await userEvent.keyboard("{End}{Enter}");
    await undo();
    await waitFor(() => expect(screen.getByRole("group", { name: "Itinerary" })).toHaveFocus());
  });

  it("goes to the file that came back", async () => {
    files = [file(3, 1)];
    open();
    await press("Delete file3.pdf");
    await undo();
    await waitFor(() => expect(screen.getByRole("link", { name: /file3\.pdf/ })).toHaveFocus());
  });

  it("does not move for someone who used the mouse", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Delete route" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Delete route" })[1]);
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByRole("button", { name: /^Alps/ })).not.toHaveFocus();
  });
});

describe("the focus after removing a stop that has no Undo", () => {
  async function removeWithFile(id: number) {
    files = [file(3, id)];
    open();
    await press(`More actions for Stop ${id}`);
    await userEvent.keyboard("{End}{Enter}");
    (await screen.findByRole("button", { name: "Remove stop" })).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("button", { name: `More actions for Stop ${id}` })).not.toBeInTheDocument());
  }

  it("goes to the next stop", async () => {
    await removeWithFile(2);
    await waitFor(() => expect(screen.getByRole("button", { name: "More actions for Stop 3" })).toHaveFocus());
  });

  it("goes to the previous stop after the last one", async () => {
    await removeWithFile(3);
    await waitFor(() => expect(screen.getByRole("button", { name: "More actions for Stop 2" })).toHaveFocus());
  });
});
