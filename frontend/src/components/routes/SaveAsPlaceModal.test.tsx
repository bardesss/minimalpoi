import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveAsPlaceModal from "./SaveAsPlaceModal";
import type { Category, RouteNode } from "../../types/api";

const createPoi = vi.fn();
const checkDuplicate = vi.fn();
vi.mock("../../queries/hooks", () => ({
  useCreatePoi: () => ({ mutateAsync: createPoi }),
  useCheckDuplicate: () => ({ mutateAsync: checkDuplicate }),
}));

const node: RouteNode = {
  id: 5, kind: "stop", position: 1, nights: null, notes: null, poi_id: null,
  name: "Viewpoint", lat: 52.3, lng: 4.9, arrive_date: null, depart_date: null,
  inbound_distance_m: null, inbound_duration_s: null, role: null,
};

const categories: Category[] = [{ id: 1, name: "Hotels", color: "#E1574C", icon: null, created_by: 1 }];

beforeEach(() => {
  createPoi.mockReset();
  checkDuplicate.mockReset();
  createPoi.mockResolvedValue({ id: 77 });
  checkDuplicate.mockResolvedValue({ duplicate_id: null });
});

describe("SaveAsPlaceModal", () => {
  it("prefills the place form from the stop", () => {
    render(<SaveAsPlaceModal node={node} categories={categories} onSaved={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Viewpoint");
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.3");
    expect(screen.getByLabelText(/longitude/i)).toHaveValue("4.9");
  });

  it("creates the place and hands its id back to the caller", async () => {
    const onSaved = vi.fn();
    render(<SaveAsPlaceModal node={node} categories={categories} onSaved={onSaved} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(createPoi).toHaveBeenCalledWith(expect.objectContaining({ name: "Viewpoint", lat: 52.3, lng: 4.9 }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(77));
  });
});
