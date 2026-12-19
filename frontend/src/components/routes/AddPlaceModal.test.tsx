import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMediaQueries } from "../../test/utils";
import AddPlaceModal from "./AddPlaceModal";

vi.mock("../../queries/hooks", () => ({
  usePois: () => ({ data: [{ id: 7, name: "Utrecht", lat: 52.09, lng: 5.12 }] }),
  useSearchPlaces: () => ({ mutateAsync: vi.fn() }),
  usePlaceDraft: () => ({ mutateAsync: vi.fn() }),
  useCreatePoi: () => ({ mutateAsync: vi.fn() }),
}));

describe("AddPlaceModal", () => {
  it("opens on the saved places, with the other ways beside it", () => {
    render(<AddPlaceModal kind="stop" onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/add stop/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Utrecht" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saved place" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Search a place" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Enter coordinates" })).toHaveAttribute("aria-pressed", "false");
  });

  it("says which day the stop lands in", () => {
    render(<AddPlaceModal kind="stop" dayLabel="THU 16 JUL" onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Add stop to THU 16 JUL" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Add stop to THU 16 JUL" })).toBeInTheDocument();
  });

  it("routes a saved-place pick into a stop body", () => {
    const onSubmit = vi.fn();
    render(<AddPlaceModal kind="stop" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(onSubmit).toHaveBeenCalledWith({ kind: "stop", poi_id: 7, nights: null });
  });

  it("includes a nights field for a stay and puts it in the body", () => {
    const onSubmit = vi.fn();
    render(<AddPlaceModal kind="stay" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/nights/i), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(onSubmit).toHaveBeenCalledWith({ kind: "stay", poi_id: 7, nights: 3 });
  });

  it("adds the role for an endpoint and omits nights", () => {
    const onSubmit = vi.fn();
    render(<AddPlaceModal kind="stop" role="start" onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.getByText(/set start place/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /enter coordinates/i }));
    fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Home" } });
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    expect(onSubmit).toHaveBeenCalledWith({ kind: "stop", role: "start", name: "Home", lat: 1, lng: 2, nights: null });
  });

  it.each([
    ["Search a place", "Search places"],
    ["Enter coordinates", "Point name"],
  ])("switches to '%s', and leaves the focus on it", async (method, field) => {
    render(<AddPlaceModal kind="stop" onSubmit={vi.fn()} onClose={vi.fn()} />);
    const chip = screen.getByRole("button", { name: method });
    chip.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText(field)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Utrecht" })).not.toBeInTheDocument();
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip).toHaveFocus();
  });

  it("wraps a long place name inside the list", () => {
    render(<AddPlaceModal kind="stop" onSubmit={vi.fn()} onClose={vi.fn()} />);
    const row = screen.getByRole("button", { name: "Utrecht" });
    expect(row).toHaveStyle({ overflowWrap: "anywhere" });
    expect(row.parentElement).toHaveStyle({ gridTemplateColumns: "minmax(0, 1fr)" });
  });

  it("starts in the search field", async () => {
    render(<AddPlaceModal kind="stay" onSubmit={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("Search places")).toHaveFocus());
  });

  it("stays out of the field on a phone, where it would open the keyboard", async () => {
    const restore = stubMediaQueries((q) => q === "(pointer: coarse)");
    try {
      render(<AddPlaceModal kind="stop" onSubmit={vi.fn()} onClose={vi.fn()} />);
      await new Promise((done) => setTimeout(done, 50));
      expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    } finally { restore(); }
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<AddPlaceModal kind="stop" onSubmit={vi.fn()} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
