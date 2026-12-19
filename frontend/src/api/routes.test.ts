import { describe, expect, it, vi, beforeEach } from "vitest";
import { clientId } from "../lib/clientId";
import { getRoutes, createRoute, addNode, deleteRouteAttachment, uploadRouteAttachment } from "./routes";

beforeEach(() => {
  vi.restoreAllMocks();
});

function mockJson(body: unknown, _ok = true, status = 200) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

describe("routes api", () => {
  it("GET /api/routes", async () => {
    const spy = mockJson([{ id: 1, name: "NL" }]);
    const rows = await getRoutes();
    expect(rows[0].name).toBe("NL");
    expect(spy.mock.calls[0][0]).toBe("/api/routes");
  });

  it("POST create sends name + start_date", async () => {
    const spy = mockJson({ id: 1, name: "NL", nodes: [], legs: [] });
    await createRoute({ name: "NL", start_date: "2026-07-14" });
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ name: "NL", start_date: "2026-07-14" });
  });

  it("addNode posts to nested nodes path", async () => {
    const spy = mockJson({ id: 1, nodes: [], legs: [] });
    await addNode(1, { kind: "stop", name: "X", lat: 1, lng: 2 });
    expect(spy.mock.calls[0][0]).toBe("/api/routes/1/nodes");
  });

  // Without it the tab that changes a file takes its own live event for a teammate's.
  it("sends the tab's id along with a file upload and a file delete", async () => {
    const spy = mockJson({});
    const sentId = (call: number) => new Headers(spy.mock.calls[call][1]?.headers).get("X-Route-Client");
    await uploadRouteAttachment(5, new File(["x"], "a.pdf"), 1);
    spy.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteRouteAttachment(5, 3);
    expect([sentId(0), sentId(1)]).toEqual([clientId, clientId]);
  });
});
