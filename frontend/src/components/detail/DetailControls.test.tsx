import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { renderWithProviders } from "../../test/utils";
import { samplePois, server } from "../../test/msw";
import DetailControls from "./DetailControls";

const poi = { ...samplePois[0], rating_count: 3 };

describe("DetailControls", () => {
  it("edits from the primary button", async () => {
    const onEdit = vi.fn();
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={onEdit} onDelete={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /edit place/i }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("deletes only after choosing Delete in the menu and confirming", async () => {
    const onDelete = vi.fn();
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={() => {}} onDelete={onDelete} />);
    expect(screen.queryByRole("button", { name: "Delete place" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /more actions/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /delete place/i }));
    expect(screen.getByText(/^Delete Café Modern\?$/)).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete place" }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("cancels the confirmation", async () => {
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={() => {}} onDelete={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /more actions/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /delete place/i }));
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.getByRole("button", { name: /edit place/i })).toBeInTheDocument();
  });

  it("renders the trailing slot in the header layout", () => {
    renderWithProviders(<DetailControls poi={poi} layout="header" onEdit={() => {}} onDelete={() => {}} trailing={<button>Close</button>} />);
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit place/i })).toBeInTheDocument();
  });

  async function armConfirm() {
    await userEvent.click(screen.getByRole("button", { name: /more actions/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /delete place/i }));
  }

  it("moves focus to Cancel when the confirmation appears, and back to the menu trigger after Cancel", async () => {
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={() => {}} onDelete={() => {}} />);
    await armConfirm();
    expect(screen.getByRole("button", { name: /cancel/i })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.getByRole("button", { name: /more actions/i })).toHaveFocus();
  });

  it("cancels the confirmation on Escape and returns focus to the menu trigger", async () => {
    const onDelete = vi.fn();
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={() => {}} onDelete={onDelete} />);
    await armConfirm();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(/^Delete Café Modern\?$/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /more actions/i })).toHaveFocus();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it.each(["footer", "header"] as const)("keeps every control at least 44px tall (%s layout)", async (layout) => {
    renderWithProviders(<DetailControls poi={poi} layout={layout} onEdit={() => {}} onDelete={() => {}} />);
    expect(screen.getByRole("button", { name: /edit place/i }).style.minHeight).toBe("44px");
    await armConfirm();
    expect(screen.getByRole("button", { name: /cancel/i }).style.minHeight).toBe("44px");
    expect(screen.getByRole("button", { name: "Delete place" }).style.minHeight).toBe("44px");
  });

  it("shows no Edit or Delete when the user cannot modify the place", () => {
    renderWithProviders(<DetailControls poi={poi} layout="header" canModify={false} onEdit={() => {}} onDelete={() => {}} trailing={<button>Close</button>} />);
    expect(screen.queryByRole("button", { name: /edit place|edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more actions/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("says which reviews go with the place", async () => {
    const comment = { poi_id: 1, user_id: 2, username: "bob", text: "hi", created_at: "", updated_at: "" };
    server.use(http.get("/api/pois/1/comments", () => HttpResponse.json([{ ...comment, id: 1 }, { ...comment, id: 2 }])));
    renderWithProviders(<DetailControls poi={poi} layout="footer" onEdit={() => {}} onDelete={() => {}} />);
    await armConfirm();
    expect(await screen.findByText("Also deletes 3 ratings and 2 comments. Routes keep the stop, without the link.")).toBeInTheDocument();
  });

  it("leaves the counts out when there is nothing to count", async () => {
    renderWithProviders(<DetailControls poi={{ ...poi, rating_count: 0 }} layout="footer" onEdit={() => {}} onDelete={() => {}} />);
    await armConfirm();
    expect(screen.getByText("Routes keep the stop, without the link.")).toBeInTheDocument();
  });
});
