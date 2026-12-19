import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RouteAttachments from "./RouteAttachments";
import type { RouteAttachment } from "../../types/api";

const upload = vi.fn();
const pending = { value: false };
const del = vi.fn();
vi.mock("../../queries/useDeletes", () => ({
  useDeleteWithUndo: () => del,
  useRemoveStop: () => vi.fn(),
}));
vi.mock("../../queries/hooks", () => ({
  useUploadRouteAttachment: () => ({ mutate: upload, isPending: pending.value }),
}));

beforeEach(() => {
  upload.mockClear();
  del.mockClear();
  pending.value = false;
});

const pdf: RouteAttachment = {
  id: 3, route_id: 1, node_id: null, filename: "hotel.pdf", content_type: "application/pdf",
  size: 2048, uploaded_by: 1, uploaded_at: "2026-07-14T00:00:00Z",
};

describe("RouteAttachments", () => {
  it("uploads a chosen file with the node id", () => {
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[]} canEdit />);
    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "hotel.pdf", { type: "application/pdf" });
    const input = screen.getByLabelText(/add file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(upload).toHaveBeenCalledWith({ file, nodeId: 5 });
  });

  it.each(["{Enter}", " "])("opens the file picker from the keyboard with '%s'", async (key) => {
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[]} canEdit />);
    const picker = vi.fn();
    screen.getByLabelText("Add file").addEventListener("click", picker);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "+ Add file" })).toHaveFocus();
    await userEvent.keyboard(key);
    expect(picker).toHaveBeenCalledOnce();
  });

  it("keeps the focus while a file uploads, and opens no second picker", async () => {
    pending.value = true;
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[]} canEdit />);
    const picker = vi.fn();
    screen.getByLabelText("Add file").addEventListener("click", picker);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "+ Add file" })).toHaveFocus();
    expect(picker).not.toHaveBeenCalled();
  });

  it("lists an existing attachment with a download link", () => {
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[pdf]} canEdit />);
    const link = screen.getByRole("link", { name: /hotel\.pdf/i });
    expect(link).toHaveAttribute("href", "/api/routes/1/attachments/3");
  });

  it("deletes an attachment when editable", () => {
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[pdf]} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: /delete hotel\.pdf/i }));
    expect(del).toHaveBeenCalledWith({ kind: "attachment", id: 3, name: "hotel.pdf", routeId: 1 });
  });

  it("hides upload and delete controls in read-only mode", () => {
    render(<RouteAttachments routeId={1} nodeId={5} attachments={[pdf]} canEdit={false} />);
    expect(screen.queryByLabelText(/add file/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete hotel\.pdf/i })).not.toBeInTheDocument();
  });
});
