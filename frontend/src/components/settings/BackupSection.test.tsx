import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import BackupSection from "./BackupSection";

afterEach(() => vi.restoreAllMocks());

const opener = () => screen.getByRole("button", { name: "Restore from a backup" });
async function openRestore() {
  renderWithProviders(<BackupSection />);
  await userEvent.click(opener());
}

describe("BackupSection", () => {
  it("keeps restore closed until it is asked for, and what was filled in after closing it", async () => {
    renderWithProviders(<BackupSection />);
    expect(opener()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/type restore/i)).not.toBeInTheDocument();
    await userEvent.click(opener());
    expect(opener()).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByRole("group", { name: "Restore from a backup" })).toHaveFocus());
    await userEvent.type(screen.getByLabelText(/type restore/i), "REST");
    await userEvent.click(opener());
    expect(screen.queryByLabelText(/type restore/i)).not.toBeInTheDocument();
    await userEvent.click(opener());
    expect(screen.getByLabelText(/type restore/i)).toHaveValue("REST");
  });

  it("downloads a full backup", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    server.use(
      http.get("/api/backup", () =>
        HttpResponse.arrayBuffer(new Uint8Array([0x50, 0x4b]).buffer, { headers: { "Content-Type": "application/zip" } }),
      ),
    );
    renderWithProviders(<BackupSection />);
    await userEvent.click(await screen.findByRole("button", { name: /download backup/i }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
  });

  it("restore copy says routes are included and API tokens are revoked", async () => {
    await openRestore();
    const hint = (await screen.findByText(/replaces everything from a backup archive/i)).closest("p");
    expect(hint).toHaveTextContent(/routes/i);
    expect(hint).toHaveTextContent(/api tokens are revoked/i);
  });

  it("restores a backup after a typed confirmation", async () => {
    let posted = false;
    server.use(http.post("/api/restore", () => { posted = true; return HttpResponse.json({ restored: { pois: 2, categories: 1 } }); }));
    await openRestore();
    await userEvent.upload(await screen.findByLabelText(/choose backup file/i), new File(["x"], "b.zip", { type: "application/zip" }));
    const restoreBtn = screen.getByRole("button", { name: /^restore now$/i });
    expect(restoreBtn).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/type restore to confirm/i), "RESTORE");
    expect(restoreBtn).toBeEnabled();
    await userEvent.click(restoreBtn);
    await waitFor(() => expect(posted).toBe(true));
    expect(await screen.findByText(/restored/i)).toBeInTheDocument();
  });

  it("puts the focus on the file once a restore has emptied the form", async () => {
    server.use(http.post("/api/restore", () => HttpResponse.json({ restored: { pois: 2 } })));
    await openRestore();
    await userEvent.upload(await screen.findByLabelText(/choose backup file/i), new File(["x"], "b.zip", { type: "application/zip" }));
    await userEvent.type(screen.getByLabelText(/type restore to confirm/i), "RESTORE");
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText(/restored 2 records/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/choose backup file/i)).toHaveFocus());
  });

  it("shows an inline message when the database is not empty (409)", async () => {
    server.use(
      http.post("/api/restore", () => HttpResponse.json({ detail: "Database is not empty — restore is only allowed into a fresh instance." }, { status: 409 })),
    );
    await openRestore();
    await userEvent.upload(await screen.findByLabelText(/choose backup file/i), new File(["x"], "b.zip", { type: "application/zip" }));
    await userEvent.type(screen.getByLabelText(/type restore to confirm/i), "RESTORE");
    await userEvent.click(screen.getByRole("button", { name: /^restore now$/i }));
    expect(await screen.findByText(/not empty/i)).toBeInTheDocument();
  });
});
