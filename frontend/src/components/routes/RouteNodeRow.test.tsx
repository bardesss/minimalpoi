import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMediaQueries } from "../../test/utils";
import RouteNodeRow from "./RouteNodeRow";
import type { Category, Poi, RouteNode } from "../../types/api";

const update = vi.fn();
const del = vi.fn();
const pending = { value: false };
vi.mock("../../queries/useDeletes", () => ({
  useDeleteWithUndo: () => vi.fn(),
  useRemoveStop: () => del,
}));
vi.mock("../../queries/hooks", () => ({
  useUpdateNode: () => ({ mutate: update, isPending: pending.value }),
}));

const drag = vi.hoisted(() => ({ active: false }));
vi.mock("@dnd-kit/sortable", async (original) => {
  const real = await original<typeof import("@dnd-kit/sortable")>();
  return { ...real, useSortable: (args: Parameters<typeof real.useSortable>[0]) => ({ ...real.useSortable(args), isDragging: drag.active }) };
});

beforeEach(() => { drag.active = false; update.mockClear(); del.mockClear(); pending.value = false; });

const stay: RouteNode = {
  id: 5, kind: "stay", position: 1, nights: 2, notes: null, poi_id: null,
  name: "Amsterdam", lat: 52.3, lng: 4.9,
  arrive_date: "2026-07-14", depart_date: "2026-07-16",
  inbound_distance_m: 0, inbound_duration_s: 0, role: null,
};

const next: RouteNode = { ...stay, id: 6, name: "Utrecht", position: 2, lat: 52.09, lng: 5.12 };

const linked: RouteNode = { ...stay, poi_id: 42 };

const poi: Poi = {
  id: 42, name: "Hotel Zoku", address: "Grote Markt 2, 2011 RD Haarlem, Netherlands",
  city: "Haarlem", country_code: "NL", lat: 52.3, lng: 4.9, category_id: 3, tags: [],
  notes: null, phone: null, email: null, website: null,
  image_url: "https://example.org/zoku.jpg", source_url: null,
  created_by: 1, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  avg_rating: 4.4, rating_count: 12,
};

const category: Category = { id: 3, name: "Hotel", color: "#2563eb", icon: "bed", created_by: 1 };
/** Amsterdam followed by Utrecht, so Amsterdam's row has a next stop. */
const ordered = [stay, next];

/** Open the row's ⋯ menu and return the item with the given label. */
async function menuItem(name: RegExp) {
  await userEvent.click(screen.getByRole("button", { name: /more actions for amsterdam/i }));
  return screen.getByRole("menuitem", { name });
}

describe("RouteNodeRow", () => {
  it("shows a stay with its date range and nights", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    expect(screen.getByText("Amsterdam")).toBeInTheDocument();
    expect(screen.getByText(/Jul 14.*Jul 16, 2026|Jul 14.*16, 2026/)).toBeInTheDocument();
    expect(screen.getByText(/2 nights/)).toBeInTheDocument();
  });

  it("leaves the route line behind while it is dragged", () => {
    const row = () => <RouteNodeRow node={stay} routeId={1} canEdit lineBefore="red" lineAfter="blue" />;
    expect(render(row()).container.querySelectorAll("[data-line]")).toHaveLength(2);
    drag.active = true;
    expect(render(row()).container.querySelectorAll("[data-line]")).toHaveLength(0);
  });

  it("has no up/down arrows", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    expect(screen.queryByRole("button", { name: /move up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /move down/i })).not.toBeInTheDocument();
  });

  it("exposes a drag handle when editable and not pinned", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    expect(screen.getByRole("button", { name: /reorder amsterdam/i })).toBeInTheDocument();
  });

  it("omits the drag handle when pinned", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit pinned />);
    expect(screen.queryByRole("button", { name: /reorder amsterdam/i })).not.toBeInTheDocument();
  });

  it("nights stepper still fires", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: /one more night/i }));
    expect(update).toHaveBeenCalledWith({ nodeId: 5, body: { nights: 3 } });
  });

  it("names the files that go with a stop, and removes it only after the confirmation", async () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit fileNames={"ticket.pdf\nhotel.pdf"} />);
    await userEvent.click(await menuItem(/^remove from route$/i));
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Remove Amsterdam and its 2 files?" })).toHaveAccessibleDescription("ticket.pdf and hotel.pdf are deleted for good.");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(await menuItem(/^remove from route$/i));
    await userEvent.click(screen.getByRole("button", { name: "Remove stop" }));
    expect(del).toHaveBeenCalledWith(stay);
  });

  it("deletes from the overflow menu", async () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    await userEvent.click(await menuItem(/^remove from route$/i));
    expect(del).toHaveBeenCalledWith(stay);
  });
});

describe("row actions", () => {
  it("lists Remove in the overflow menu", async () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit ordered={ordered} />);
    expect(await menuItem(/^remove from route$/i)).toBeInTheDocument();
  });

  it("navigates from a node that has a next stop", async () => {
    const onNavigate = vi.fn();
    render(<RouteNodeRow node={stay} routeId={1} canEdit ordered={ordered} onNavigate={onNavigate} />);
    await userEvent.click(screen.getByRole("button", { name: /navigate from amsterdam to the next stop/i }));
    expect(onNavigate).toHaveBeenCalledWith(5);
  });

  it("omits the navigate button on the last node", () => {
    render(<RouteNodeRow node={next} routeId={1} canEdit ordered={ordered} onNavigate={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /navigate from/i })).not.toBeInTheDocument();
    // The menu is still there — only the hop is missing.
    expect(screen.getByRole("button", { name: /more actions for utrecht/i })).toBeInTheDocument();
  });

  it("omits the navigate button when no ordered list is given", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    expect(screen.queryByRole("button", { name: /navigate from/i })).not.toBeInTheDocument();
  });

  it("omits the whole action cluster when not editable", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit={false} ordered={ordered} onNavigate={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /navigate from/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more actions/i })).not.toBeInTheDocument();
  });
});

describe("saved-POI badge", () => {
  it("shows a Saved place badge when the node is a saved POI", () => {
    render(<RouteNodeRow node={{ ...stay, poi_id: 42 }} routeId={1} canEdit />);
    expect(screen.getByLabelText("Saved place")).toBeInTheDocument();
  });
  it("shows no badge for an ad-hoc point", () => {
    render(<RouteNodeRow node={{ ...stay, poi_id: null }} routeId={1} canEdit />);
    expect(screen.queryByLabelText("Saved place")).not.toBeInTheDocument();
  });
});

describe("order number in the circle", () => {
  it("shows the seq number for a middle node", () => {
    render(<RouteNodeRow node={{ ...stay, role: null }} routeId={1} canEdit seq={3} />);
    expect(screen.getByText("3")).toBeInTheDocument();
  });
  it("shows a start glyph for a start node regardless of seq", () => {
    render(<RouteNodeRow node={{ ...stay, kind: "stop", role: "start" }} routeId={1} canEdit pinned />);
    expect(screen.getByText("▶")).toBeInTheDocument();
  });
});

describe("drag affordance placement", () => {
  it("puts the drag role on the grip, not the whole row (desktop)", () => {
    const { container } = render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    const grip = screen.getByRole("button", { name: /reorder amsterdam/i });
    expect(grip.tagName).toBe("SPAN");
    // The outer row is the single root element (it carries ref={setNodeRef}
    // plus the hover handlers), as opposed to the inner flex:1 content div
    // wrapping the name/badge/remove-button group.
    const row = container.firstChild as HTMLElement;
    expect(row).not.toHaveAttribute("role", "button");
    expect(row).not.toHaveAttribute("tabindex");
  });
});

describe("hover highlight", () => {
  it("fires onHover with the id on enter and null on leave", () => {
    const onHover = vi.fn();
    render(<RouteNodeRow node={stay} routeId={1} canEdit onHover={onHover} />);
    const row = screen.getByText("Amsterdam").closest("div")!.parentElement!;
    fireEvent.mouseEnter(row);
    expect(onHover).toHaveBeenCalledWith(5);
    fireEvent.mouseLeave(row);
    expect(onHover).toHaveBeenCalledWith(null);
  });
});

describe("nights stepper guards", () => {
  it("stepper does nothing while pending, and can keep the focus", () => {
    pending.value = true;
    render(<RouteNodeRow node={stay} routeId={1} canEdit />);
    for (const name of [/one more night/i, /one fewer night/i]) {
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      expect(button).not.toHaveAttribute("disabled");
    }
    expect(update).not.toHaveBeenCalled();
  });

  it("stepper never goes above 365 nights", () => {
    render(<RouteNodeRow node={{ ...stay, nights: 365 }} routeId={1} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: /one more night/i }));
    expect(update).toHaveBeenCalledWith({ nodeId: 5, body: { nights: 365 } });
  });
});

describe("linked place details", () => {
  it("shows a thumbnail when the place has an image", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={poi} category={category} />);
    expect(screen.getByTestId("stop-thumb")).toBeInTheDocument();
  });

  it("renders nothing in its place when the place has no image", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={{ ...poi, image_url: null }} category={category} />);
    expect(screen.queryByTestId("stop-thumb")).not.toBeInTheDocument();
  });

  it("shows the category name", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={poi} category={category} />);
    expect(screen.getByText("Hotel")).toBeInTheDocument();
  });

  it("describes the rating the way the place cards do", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={poi} category={category} />);
    const rating = screen.getByLabelText("Average rating 4.4 from 12 ratings");
    expect(rating.textContent).toContain("4.4");
    expect(rating.textContent).toContain("(12)");
  });

  it("omits the rating for an unrated place", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={{ ...poi, avg_rating: null, rating_count: 0 }} />);
    expect(screen.queryByLabelText(/average rating/i)).not.toBeInTheDocument();
  });

  it("shows the city with its country flag", async () => {
    const { container } = render(<RouteNodeRow node={linked} routeId={1} canEdit poi={poi} category={category} />);
    expect(screen.getByText("Haarlem")).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector("title")?.textContent).toBe("NL"));
  });

  it("falls back to the address when city and country code are unset", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={{ ...poi, city: null, country_code: null }} />);
    expect(screen.getByText("Haarlem")).toBeInTheDocument();
  });

  // The public share view reuses this row with no places, categories or
  // settings of its own, so it must render exactly as it did before W3.
  it("renders no place details when no poi is passed", () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit={false} />);
    expect(screen.queryByTestId("stop-thumb")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/average rating/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Haarlem")).not.toBeInTheDocument();
    expect(screen.queryByText("Hotel")).not.toBeInTheDocument();
  });
});

describe("save as place", () => {
  it("offers it above Remove for an ad-hoc stop", async () => {
    const onSaveAsPlace = vi.fn();
    render(<RouteNodeRow node={stay} routeId={1} canEdit onSaveAsPlace={onSaveAsPlace} />);
    const item = await menuItem(/^save as place$/i);
    expect(screen.getAllByRole("menuitem").map((el) => el.textContent)).toEqual(["Save as place", "Remove from route"]);
    await userEvent.click(item);
    expect(onSaveAsPlace).toHaveBeenCalledWith(stay);
  });

  it("omits it for a stop that already links to a place", async () => {
    render(<RouteNodeRow node={linked} routeId={1} canEdit poi={poi} onSaveAsPlace={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /more actions for amsterdam/i }));
    expect(screen.queryByRole("menuitem", { name: /save as place/i })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^remove from route$/i })).toBeInTheDocument();
  });

  it("offers nothing at all on a read-only route", () => {
    render(<RouteNodeRow node={stay} routeId={1} canEdit={false} onSaveAsPlace={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /more actions/i })).not.toBeInTheDocument();
  });
});

describe("finding a stop on the map", () => {
  it("marks it with a tap on a touch screen", () => {
    const restore = stubMediaQueries((q) => q === "(pointer: coarse)");
    try {
      const onHover = vi.fn();
      render(<RouteNodeRow node={stay} routeId={1} canEdit onHover={onHover} />);
      fireEvent.click(screen.getByTestId("stop-name"));
      expect(onHover).toHaveBeenCalledWith(5);
    } finally { restore(); }
  });

  it("leaves that to pointing with a mouse", () => {
    const onHover = vi.fn();
    render(<RouteNodeRow node={stay} routeId={1} canEdit onHover={onHover} />);
    fireEvent.click(screen.getByTestId("stop-name"));
    expect(onHover).not.toHaveBeenCalled();
  });
});
