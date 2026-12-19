import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SavedPlacePanel from "./SavedPlacePanel";

const utrecht = { id: 7, name: "Utrecht", lat: 52.09, lng: 5.12 };
const pois = vi.hoisted(() => ({ query: {} as { data?: unknown[]; isError?: boolean } }));
beforeEach(() => { pois.query = { data: [utrecht] }; });

vi.mock("../../../queries/hooks", () => ({
  usePois: () => pois.query,
}));

describe("SavedPlacePanel", () => {
  it("picks a saved place by poi_id", () => {
    const onPick = vi.fn();
    render(<SavedPlacePanel onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(onPick).toHaveBeenCalledWith({ poi_id: 7 });
  });

  it("filters the list by the search box", () => {
    render(<SavedPlacePanel onPick={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Search places"), { target: { value: "zzz" } });
    expect(screen.getByText("No places match “zzz”.")).toBeInTheDocument();
  });

  it("tells no places yet from no match, and neither while loading", () => {
    pois.query = {};
    const { rerender } = render(<SavedPlacePanel onPick={vi.fn()} />);
    expect(screen.getByRole("status", { name: "Loading your places" })).toBeInTheDocument();
    expect(screen.queryByText(/no places/i)).not.toBeInTheDocument();
    pois.query = { data: [] };
    rerender(<SavedPlacePanel onPick={vi.fn()} />);
    expect(screen.getByText("No places yet. Search for one, or enter coordinates.")).toBeInTheDocument();
  });
});
