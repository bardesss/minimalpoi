import { beforeEach, describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { makeClient, renderWithProviders } from "../../test/utils";
import type { RouteAttachment, RouteDetail, RouteNode } from "../../types/api";
import { useRoute } from "../../queries/hooks";
import RouteNodeRow from "./RouteNodeRow";

/* Removing a stop while a teammate adds files to it: the row, the hooks and the
 * cache for real, against a server that answers like the backend. */

const stop = (id: number, name: string): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name, lat: id, lng: id,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: null, role: null,
});
const file = (id: number, filename: string): RouteAttachment => ({
  id, route_id: 5, node_id: 1, filename, content_type: "application/pdf", size: 1, uploaded_by: 2, uploaded_at: "",
});

let nodes: RouteNode[];
let files: RouteAttachment[];
/** The known_files of every removal the server was asked for. */
let asked: (string | null)[];
const detail = (): RouteDetail => ({
  id: 5, name: "Alps", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-14", node_count: nodes.length,
  created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes, legs: [], attachments: files, total_distance_m: 0, total_duration_s: 0,
});

beforeEach(() => {
  nodes = [stop(1, "Hotel"), stop(2, "Museum")];
  files = [];
  asked = [];
  server.use(
    http.get("/api/routes/5", () => HttpResponse.json(detail())),
    http.get("/api/routes", () => HttpResponse.json([])),
    http.delete("/api/routes/5/nodes/1", ({ request }) => {
      const raw = new URL(request.url).searchParams.get("known_files");
      asked.push(raw);
      const known = raw?.split(",").map(Number) ?? [];
      if (files.some((f) => !known.includes(f.id))) return HttpResponse.json({ detail: "It has a file you have not seen yet." }, { status: 409 });
      nodes = nodes.filter((n) => n.id !== 1);
      files = [];
      return HttpResponse.json(detail());
    }),
  );
});

function Rows() {
  const route = useRoute(5).data;
  return route?.nodes.map((n) => (
    <RouteNodeRow key={n.id} node={n} routeId={5} canEdit fileNames={route.attachments.filter((a) => a.node_id === n.id).map((a) => a.filename).join("\n")} />
  ));
}

async function open() {
  const client = makeClient();
  renderWithProviders(<Rows />, { client });
  await screen.findByText("Hotel");
  return client;
}
async function remove() {
  await userEvent.click(screen.getByRole("button", { name: "More actions for Hotel" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Remove from route" }));
}
const refetch = (client: ReturnType<typeof makeClient>) => act(() => client.invalidateQueries({ queryKey: ["routes", 5] }));

describe("removing a stop that has a file this person has not seen", () => {
  it("asks first and names the file, and keeps both on Cancel", async () => {
    await open();
    files = [file(3, "ticket.pdf")]; // a teammate, just now
    await remove();
    expect(await screen.findByRole("group", { name: "Remove Hotel and its file?" })).toHaveAccessibleDescription("ticket.pdf is deleted for good.");
    expect(screen.queryByText(/^Removed/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Hotel")).toBeInTheDocument();
    expect(asked).toEqual([""]);
    expect(files).toHaveLength(1);
  });

  it("removes it after the confirmation, without an Undo", async () => {
    await open();
    files = [file(3, "ticket.pdf")];
    await remove();
    await userEvent.click(await screen.findByRole("button", { name: "Remove stop" }));
    await waitFor(() => expect(screen.queryByText("Hotel")).not.toBeInTheDocument());
    expect(asked).toEqual(["", "3"]);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("asks again when another file comes in while the question is open", async () => {
    files = [file(3, "ticket.pdf")];
    await open();
    await remove();
    files = [...files, file(4, "hotel.pdf")];
    await userEvent.click(screen.getByRole("button", { name: "Remove stop" }));
    expect(await screen.findByRole("group", { name: "Remove Hotel and its 2 files?" })).toBeInTheDocument();
    expect(screen.getByText("Hotel")).toBeInTheDocument();
  });

  it("keeps the keyboard focus: on the question, again on a new one, then on the next stop", async () => {
    await open();
    files = [file(3, "ticket.pdf")];
    screen.getByRole("button", { name: "More actions for Hotel" }).focus();
    await userEvent.keyboard("{Enter}");
    screen.getByRole("menuitem", { name: "Remove from route" }).focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("group", { name: "Remove Hotel and its file?" });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();

    files = [...files, file(4, "hotel.pdf")];
    await userEvent.keyboard("{Tab}{Enter}");
    await screen.findByRole("group", { name: "Remove Hotel and its 2 files?" });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();

    await userEvent.keyboard("{Tab}{Enter}");
    await waitFor(() => expect(screen.queryByText("Hotel")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "More actions for Museum" })).toHaveFocus());
  });

  describe("when the question comes late", () => {
    /** Refuses the removal, but only answers when told to. */
    function holdAnswer() {
      let release = () => {};
      const held = new Promise<void>((resolve) => { release = resolve; });
      server.use(http.delete("/api/routes/5/nodes/1", async () => { await held; return HttpResponse.json({ detail: "x" }, { status: 409 }); }));
      return () => act(async () => { release(); });
    }

    it("leaves the focus where the user is typing, and is announced", async () => {
      renderWithProviders(<><Rows /><input aria-label="Notes" /></>);
      await screen.findByText("Hotel");
      files = [file(3, "ticket.pdf")];
      const answer = holdAnswer();
      await remove();
      await userEvent.type(screen.getByLabelText("Notes"), "hel");
      await answer();
      expect(await screen.findByRole("alert")).toHaveTextContent("Remove Hotel and its file?");
      await userEvent.keyboard("lo");
      expect(screen.getByLabelText("Notes")).toHaveFocus();
      expect(screen.getByLabelText("Notes")).toHaveValue("hello");
      // Closed on the keyboard later, the focus goes to the stop it was about.
      screen.getByRole("button", { name: "Cancel" }).focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("button", { name: "More actions for Hotel" })).toHaveFocus());
    });

    it("takes the focus when nothing was pressed since", async () => {
      await open();
      files = [file(3, "ticket.pdf")];
      const answer = holdAnswer();
      await remove();
      await answer();
      await screen.findByRole("group", { name: "Remove Hotel and its file?" });
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("says so when the files cannot be fetched", async () => {
    await open();
    files = [file(3, "ticket.pdf")];
    server.use(http.get("/api/routes/5", () => HttpResponse.error()));
    await remove();
    expect(await screen.findByText("Couldn't remove Hotel. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.getByText("Hotel")).toBeInTheDocument();
  });

  it("says so when the file is gone again by the time it looks", async () => {
    await open();
    files = [file(3, "ticket.pdf")];
    server.use(http.get("/api/routes/5", () => { files = []; return HttpResponse.json(detail()); }));
    await remove();
    expect(await screen.findByText("Couldn't remove Hotel: It has a file you have not seen yet.")).toBeInTheDocument();
  });

  it("drops the question for good when a teammate deletes the last file", async () => {
    files = [file(3, "ticket.pdf")];
    const client = await open();
    await remove();
    files = [];
    await refetch(client);
    await waitFor(() => expect(screen.queryByRole("group", { name: /^Remove Hotel/ })).not.toBeInTheDocument());
    files = [file(4, "hotel.pdf")];
    await refetch(client);
    await waitFor(() => expect(client.getQueryData<RouteDetail>(["routes", 5])?.attachments).toHaveLength(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByRole("group", { name: /^Remove Hotel/ })).not.toBeInTheDocument();
  });
});
