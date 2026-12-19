import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import { scheduleDelete } from "../../lib/pendingDeletes";
import ImportExportSection from "./ImportExportSection";

afterEach(() => vi.restoreAllMocks());

describe("ImportExportSection", () => {
  it("imports a file and shows the summary", async () => {
    server.use(
      http.post("/api/pois/import", () =>
        HttpResponse.json({ created: 3, skipped: 1, errors: [{ row: 2, reason: "missing name" }], created_ids: [1, 2, 3] }),
      ),
    );
    renderWithProviders(<ImportExportSection />);
    const file = new File(["name,lat,lng\nA,1,2\n"], "places.csv", { type: "text/csv" });
    await userEvent.upload(screen.getByLabelText(/choose file/i), file);
    await waitFor(() => expect(screen.getByText(/3 added/i)).toBeInTheDocument());
    expect(screen.getByText(/1 skipped/i)).toBeInTheDocument();
    expect(screen.getByText(/row 2: missing name/i)).toBeInTheDocument();
    expect(screen.queryByText(/without their image/i)).not.toBeInTheDocument();
  });

  it("finishes pending deletes before an import, which skips places that are still there", async () => {
    const asked: string[] = [];
    server.use(http.post("/api/pois/import", () => { asked.push("import"); return HttpResponse.json({ created: 1, skipped: 0, errors: [], created_ids: [1] }); }));
    scheduleDelete({ kind: "poi", id: 1, send: async () => { asked.push("delete"); }, onClosed: () => {} });
    renderWithProviders(<ImportExportSection />);
    await userEvent.upload(screen.getByLabelText(/choose file/i), new File(["{}"], "places.geojson"));
    await screen.findByText(/1 added/i);
    expect(asked).toEqual(["delete", "import"]);
  });

  it("says how many places were imported without their image", async () => {
    server.use(
      http.post("/api/pois/import", () =>
        HttpResponse.json({ created: 60, skipped: 0, errors: [], created_ids: [], images_skipped: 10 }),
      ),
    );
    renderWithProviders(<ImportExportSection />);
    const file = new File(["{}"], "places.geojson", { type: "application/geo+json" });
    await userEvent.upload(screen.getByLabelText(/choose file/i), file);
    expect(await screen.findByText(/10 places imported without an image/i)).toBeInTheDocument();
  });

  it("exports and triggers a download", async () => {
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    server.use(
      http.get("/api/pois/export", () =>
        HttpResponse.text('{"type":"FeatureCollection","features":[]}', {
          headers: { "Content-Type": "application/geo+json" },
        }),
      ),
    );
    renderWithProviders(<ImportExportSection />);
    await userEvent.click(screen.getByRole("button", { name: /export geojson/i }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(createUrl).toHaveBeenCalledOnce();
  });

  it("shows the server message when export fails", async () => {
    server.use(http.get("/api/pois/export", () => HttpResponse.json({ detail: "Export is unavailable" }, { status: 500 })));
    renderWithProviders(<ImportExportSection />);
    await userEvent.click(screen.getByRole("button", { name: /export geojson/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/export is unavailable/i);
  });

  it("shows the server message when an import is rejected", async () => {
    server.use(http.post("/api/pois/import", () => HttpResponse.json({ detail: "File too large" }, { status: 413 })));
    renderWithProviders(<ImportExportSection />);
    await userEvent.upload(screen.getByLabelText(/choose file/i), new File(["x"], "p.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/file too large/i);
  });

  it("keeps the import input focusable (visually hidden, not display:none)", () => {
    renderWithProviders(<ImportExportSection />);
    const input = screen.getByLabelText(/choose file/i);
    expect(input.style.display).not.toBe("none");
    input.focus();
    expect(input).toHaveFocus();
  });
});
