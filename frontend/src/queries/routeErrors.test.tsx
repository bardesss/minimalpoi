import { beforeEach, describe, expect, it } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders } from "../test/utils";
import RouteAttachments from "../components/routes/RouteAttachments";
import { useAddNode, useRoute, useUpdateNode } from "./hooks";

/* A change to a route that fails says so, also when its row is gone by then. */

const refuse = (status: number, detail: string) => () => HttpResponse.json({ detail }, { status });
const pdf = new File(["%PDF"], "ticket.pdf", { type: "application/pdf" });
const inLiveRegion = (el: HTMLElement) => expect(el.closest('[aria-live="polite"]')).not.toBeNull();

let fetched: number;
beforeEach(() => {
  fetched = 0;
  server.use(http.get("/api/routes/5", () => { fetched += 1; return HttpResponse.json({ id: 5, nodes: [], attachments: [] }); }));
});

function Stop() {
  useRoute(5);
  return <RouteAttachments routeId={5} nodeId={1} attachments={[]} canEdit />;
}

describe("a failed upload", () => {
  it.each([
    [413, "File too large (max 10 MB)"],
    [415, "Unsupported file (PDF, PNG, JPEG, WebP only)"],
    [400, "This stop is no longer in the route"],
  ])("names the file and gives the server's reason for a %i", async (status, detail) => {
    server.use(http.post("/api/routes/5/attachments", refuse(status, detail)));
    renderWithProviders(<Stop />);
    await userEvent.upload(screen.getByLabelText("Add file"), pdf);
    inLiveRegion(await screen.findByText(`Couldn't add ticket.pdf: ${detail}`));
    expect(screen.getByRole("button", { name: "+ Add file" })).not.toHaveAttribute("aria-disabled");
  });

  it("says so when the server cannot be reached", async () => {
    server.use(http.post("/api/routes/5/attachments", () => HttpResponse.error()));
    renderWithProviders(<Stop />);
    await userEvent.upload(screen.getByLabelText("Add file"), pdf);
    expect(await screen.findByText("Couldn't add ticket.pdf. Check your connection and try again.")).toBeInTheDocument();
  });

  it("gives the status when a proxy answers without a message", async () => {
    server.use(http.post("/api/routes/5/attachments", () => new HttpResponse("<html>", { status: 413, statusText: "" })));
    renderWithProviders(<Stop />);
    await userEvent.upload(screen.getByLabelText("Add file"), pdf);
    expect(await screen.findByText(/^Couldn't add ticket\.pdf: .*413|^Couldn't add ticket\.pdf: (Payload|Content) Too Large/i)).toBeInTheDocument();
  });
});

function KeepRoute() {
  useRoute(5);
  return null;
}

function Changes() {
  const add = useAddNode(5);
  const update = useUpdateNode(5);
  return (
    <>
      <button onClick={() => add.mutate({ kind: "stay", poi_id: 1 })}>add stay</button>
      <button onClick={() => update.mutate({ nodeId: 1, body: { nights: 2 } })}>update</button>
    </>
  );
}

describe("a failed change to a stop", () => {
  it("says so when a stop cannot be added", async () => {
    server.use(http.post("/api/routes/5/nodes", refuse(429, "Too many requests")));
    renderWithProviders(<Changes />);
    await userEvent.click(screen.getByRole("button", { name: "add stay" }));
    inLiveRegion(await screen.findByText("Couldn't add the stay: Too many requests"));
  });

  it("says so when a stop cannot be changed", async () => {
    server.use(http.patch("/api/routes/5/nodes/1", refuse(404, "Not found")));
    renderWithProviders(<Changes />);
    await userEvent.click(screen.getByRole("button", { name: "update" }));
    inLiveRegion(await screen.findByText("Couldn't change the stop: Not found"));
  });

  it("still says so when its row is gone by then, and fetches the route", async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    server.use(http.patch("/api/routes/5/nodes/1", async () => { await held; return refuse(404, "Not found")(); }));
    const { rerender } = renderWithProviders(<><KeepRoute /><Changes /></>);
    await waitFor(() => expect(fetched).toBe(1));
    await userEvent.click(screen.getByRole("button", { name: "update" }));
    rerender(<><KeepRoute /></>);
    expect(screen.queryByRole("button", { name: "update" })).not.toBeInTheDocument();
    await act(async () => { answer(); });
    expect(await screen.findByText("Couldn't change the stop: Not found")).toBeInTheDocument();
    await waitFor(() => expect(fetched).toBeGreaterThan(1));
  });
});
