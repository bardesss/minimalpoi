import { describe, expect, it, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import RouteFormModal from "./RouteFormModal";
import type { RouteDetail } from "../../types/api";

const createPlan = vi.fn().mockResolvedValue({ id: 1 });
const updatePlan = vi.fn().mockResolvedValue({ id: 1 });
vi.mock("../../queries/hooks", () => ({
  useCreateRoutePlan: () => ({ mutateAsync: createPlan, isPending: false }),
  useUpdateRoutePlan: () => ({ mutateAsync: updatePlan, isPending: false }),
  usePois: () => ({ data: [{ id: 7, name: "Utrecht", lat: 52.09, lng: 5.12 }] }),
  useSearchPlaces: () => ({ mutateAsync: vi.fn() }),
  usePlaceDraft: () => ({ mutateAsync: vi.fn() }),
  useCreatePoi: () => ({ mutateAsync: vi.fn() }),
}));

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const existing: RouteDetail = {
  id: 1, name: "NL", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
  node_count: 1, created_by: 1, owner_username: "a", team_id: null, team_name: null, round_trip: true, can_edit: true,
  nodes: [{ id: 10, kind: "stop", role: "start", position: 1, nights: null, notes: null, poi_id: null, name: "Urk", lat: 1, lng: 1, arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null }],
  legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};

describe("RouteFormModal", () => {
  it("edit mode prefills the route and saves through the update plan", async () => {
    wrap(<RouteFormModal teams={[]} existing={existing} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText(/edit route/i)).toBeInTheDocument();
    expect((screen.getByLabelText(/route name/i) as HTMLInputElement).value).toBe("NL");
    expect(screen.getByText(/urk/i)).toBeInTheDocument(); // existing start label
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    await vi.waitFor(() => expect(updatePlan).toHaveBeenCalledWith(expect.objectContaining({ id: 1, roundTrip: true, start: null, startNodeId: 10 })));
  });

  it("shows the route's current team even when it's not in the teams prop", async () => {
    const existingWithTeam: RouteDetail = { ...existing, team_id: 42, team_name: "Roaming Crew" };
    wrap(<RouteFormModal teams={[{ id: 2, name: "Other Team" }]} existing={existingWithTeam} onClose={vi.fn()} onSaved={vi.fn()} />);
    const select = screen.getByLabelText(/team \(optional\)/i) as HTMLSelectElement;
    expect(select.value).toBe("42");
    expect(screen.getByRole("option", { name: "Roaming Crew" })).toBeInTheDocument();
  });

  it("create mode still opens the place chooser and creates", async () => {
    wrap(<RouteFormModal teams={[]} existing={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText(/new route/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /set start place/i }));
    fireEvent.click(screen.getByRole("button", { name: /saved place/i }));
    fireEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    expect(screen.getByText(/utrecht/i)).toBeInTheDocument();
  });

  it("gives the focus to Change once a start place is chosen", async () => {
    wrap(<RouteFormModal teams={[]} existing={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    for (const name of [/set start place/i, /saved place/i, "Utrecht"]) {
      screen.getByRole("button", { name }).focus();
      await userEvent.keyboard("{Enter}");
    }
    await waitFor(() => expect(screen.getByRole("button", { name: "Change" })).toHaveFocus());
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    wrap(<RouteFormModal teams={[]} existing={existing} onClose={onClose} onSaved={vi.fn()} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  // Stacked-dialog regression: with the nested AddPlaceModal open, a single
  // Escape must close ONLY the top-most dialog (AddPlaceModal), leaving the
  // in-progress route form open — pressing it must not discard the form.
  it("Escape closes only the nested AddPlaceModal, keeping the route form open", async () => {
    const onClose = vi.fn();
    wrap(<RouteFormModal teams={[]} existing={null} onClose={onClose} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /set start place/i }));
    expect(screen.getByRole("dialog", { name: "Set start place" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Set start place" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "New route" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("renders into document.body, outside any transformed ancestor", () => {
    const { container } = wrap(
      <div style={{ transform: "translateY(100px)" }}>
        <RouteFormModal teams={[]} existing={null} onClose={vi.fn()} onSaved={vi.fn()} />
      </div>,
    );
    const dialog = screen.getByRole("dialog", { name: "New route" });
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
  });

  // Regression for the <form> wrap added for Enter-to-submit: pressing Enter
  // in the plain name field should submit the form (native implicit submit),
  // not be swallowed — there's no dedicated action button on this field.
  it("pressing Enter in the name field submits the form and saves", async () => {
    const onSaved = vi.fn();
    wrap(<RouteFormModal teams={[]} existing={existing} onClose={vi.fn()} onSaved={onSaved} />);
    await userEvent.click(screen.getByLabelText(/route name/i));
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 1 }));
  });

  it("lets the two dates share a phone's width", () => {
    wrap(<RouteFormModal teams={[]} onSaved={vi.fn()} onClose={vi.fn()} />);
    for (const label of ["Start date", "End date (optional)"]) {
      // A date field is as wide as its text asks, and would push past the form.
      expect(screen.getByLabelText(label, { selector: "input" }).parentElement).toHaveStyle({ minWidth: "0" });
    }
  });

  it("says what is missing instead of a button that does nothing", async () => {
    createPlan.mockClear();
    wrap(<RouteFormModal teams={[]} existing={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/round trip/i));
    const save = screen.getByRole("button", { name: /create route/i });
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(screen.getByLabelText(/route name/i)).toHaveAccessibleDescription("Give the route a name");
    expect(screen.getByLabelText(/route name/i)).toHaveFocus();
    expect(screen.getByLabelText(/start date/i)).toHaveAccessibleDescription("Pick a start date");
    expect(screen.getByRole("button", { name: /set start place/i })).toHaveAccessibleDescription("Choose a start place");
    expect(screen.getByRole("button", { name: /set end place/i })).toHaveAccessibleDescription("Choose an end place");
    expect(createPlan).not.toHaveBeenCalled();
    // Ending where you start needs no end place.
    fireEvent.click(screen.getByLabelText(/round trip/i));
    expect(screen.queryByText("Choose an end place")).not.toBeInTheDocument();
  });

  it("checks that the end is not before the start", async () => {
    updatePlan.mockClear();
    wrap(<RouteFormModal teams={[]} existing={existing} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: "2026-07-13" } });
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(screen.getByLabelText(/end date/i)).toHaveAccessibleDescription("The end date is before the start date");
    expect(updatePlan).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: "2026-07-14" } });
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(updatePlan).toHaveBeenCalledOnce();
  });

  it("puts the server's answer at its field", async () => {
    updatePlan.mockRejectedValueOnce(new ApiError(422, "name: too long", { name: "String should have at most 200 characters" }));
    wrap(<RouteFormModal teams={[]} existing={existing} onClose={vi.fn()} onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("String should have at most 200 characters");
    expect(screen.getByLabelText(/route name/i)).toBeInvalid();
  });
});

describe("closing the route form", () => {
  const question = () => screen.queryByRole("group", { name: "Discard changes?" });
  const pop = () => act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
  function open(route: RouteDetail | null = existing) {
    const onClose = vi.fn();
    wrap(<RouteFormModal teams={[]} existing={route} onClose={onClose} onSaved={vi.fn()} />);
    return onClose;
  }

  it("goes without a question when nothing changed, also with Back", () => {
    const onClose = open();
    pop();
    expect(onClose).toHaveBeenCalledOnce();
    expect(question()).not.toBeInTheDocument();
  });

  it.each([
    ["Escape", () => userEvent.keyboard("{Escape}")],
    ["Back", async () => pop()],
    ["Cancel", () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["the close button", () => userEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["a press outside", () => userEvent.click(screen.getByRole("dialog").parentElement!)],
  ])("asks first with %s once something is typed", async (_way, leave) => {
    const onClose = open(null);
    await userEvent.type(screen.getByLabelText(/route name/i), "Alps");
    await leave();
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
    expect(question()).not.toBeInTheDocument();
    expect(screen.getByLabelText(/route name/i)).toHaveValue("Alps");
    expect(document.body).not.toHaveFocus();
    await leave();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("counts a chosen place and the round trip as changes", async () => {
    const onClose = open();
    await userEvent.click(screen.getByRole("checkbox", { name: /round trip/i }));
    await userEvent.keyboard("{Escape}");
    expect(question()).toBeInTheDocument();
    await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /round trip/i }));
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    await userEvent.click(screen.getByRole("button", { name: /saved place/i }));
    await userEvent.click(screen.getByRole("button", { name: "Utrecht" }));
    await userEvent.keyboard("{Escape}");
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the place dialog with Back while that is open", async () => {
    const onClose = open();
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    pop();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
