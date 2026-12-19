import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders, stubPhoneWidth } from "../test/utils";
import { server } from "../test/msw";
import type { RouteDetail, RouteNode } from "../types/api";
import RoutesPage from "./RoutesPage";

vi.mock("../components/routes/RouteMap", () => ({ default: () => null }));
vi.mock("../queries/useRouteEvents", () => ({ useRouteEvents: () => {} }));

const node = (id: number): RouteNode => ({
  id, kind: "stop", position: id, nights: null, notes: null, poi_id: null, name: `Stop ${id}`, lat: id, lng: id,
  arrive_date: null, depart_date: null, inbound_distance_m: null, inbound_duration_s: null, day_offset: 0, role: null,
});
const route: RouteDetail = {
  id: 5, name: "Alps", start_date: "2099-07-14", end_date: null, scheduled_end_date: "2099-07-14", node_count: 2,
  created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false, can_edit: true,
  nodes: [node(1), node(2)], legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
};

let width: ReturnType<typeof stubPhoneWidth>;
beforeEach(() => {
  server.use(http.get("/api/routes/5", () => HttpResponse.json(route)));
});
afterEach(() => width.restore());

async function openRoute(phone: boolean) {
  width = stubPhoneWidth(phone);
  renderWithProviders(<Routes><Route path="/routes/:id" element={<RoutesPage />} /></Routes>, { route: "/routes/5" });
  await screen.findByRole("button", { name: "More actions for Stop 1" });
}
async function press(name: string | RegExp, role = "button") {
  (await screen.findByRole(role, { name })).focus();
  await userEvent.keyboard("{Enter}");
}

/** Opens each dialog, types in it, and says what was typed and which button opened it. */
const dialogs = {
  "Save as place": {
    opener: "More actions for Stop 1",
    open: async () => {
      await press("More actions for Stop 1");
      await press("Save as place", "menuitem");
      fireEvent.change(await screen.findByLabelText(/^name$/i), { target: { value: "Typed" } });
      fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "45.5" } });
    },
    kept: () => {
      expect(screen.getByLabelText(/^name$/i)).toHaveValue("Typed");
      expect(screen.getByLabelText("Latitude")).toHaveValue("45.5");
    },
  },
  "Add stop": {
    opener: /^Add stop to/,
    open: async () => {
      await press(/^Add stop to/);
      await press("Enter coordinates");
      fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Typed" } });
    },
    kept: () => expect(screen.getByLabelText("Point name")).toHaveValue("Typed"),
  },
  "Add stay": {
    opener: /^Add stay to/,
    open: async () => {
      await press(/^Add stay to/);
      await press("Enter coordinates");
      fireEvent.change(screen.getByLabelText("Nights"), { target: { value: "4" } });
      fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Typed" } });
    },
    kept: () => {
      expect(screen.getByLabelText("Nights")).toHaveValue(4);
      expect(screen.getByLabelText("Point name")).toHaveValue("Typed");
    },
  },
  Navigate: {
    opener: /^Navigate from Stop 1/,
    open: () => press(/^Navigate from Stop 1/),
    kept: () => expect(screen.getByRole("dialog", { name: "Stop 1 → Stop 2" })).toBeInTheDocument(),
  },
};

describe.each(Object.entries(dialogs))("turning the phone with %s open", (_, { opener, open, kept }) => {
  it.each([["portrait", true], ["landscape", false]])("keeps it, starting in %s", async (_name, phone) => {
    await openRoute(phone);
    await open();
    width.setPhone(!phone);
    kept();
    width.setPhone(phone);
    kept();
  });

  it("gives the focus back to the button that opened it", async () => {
    await openRoute(true);
    await open();
    width.setPhone(false);
    await userEvent.keyboard("{Escape}");
    const discard = screen.queryByRole("button", { name: "Discard" });
    if (discard) await userEvent.click(discard);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: opener })).toHaveFocus());
  });

  it("keeps it when the sidebar was collapsed in landscape", async () => {
    await openRoute(false);
    await userEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    width.setPhone(true);
    await open();
    width.setPhone(false);
    kept();
  });
});

describe("turning the phone on the route screen", () => {
  it("keeps a day folded and the question about a stop open", async () => {
    await openRoute(true);
    await userEvent.click(screen.getByRole("button", { name: "Delete route" }));
    width.setPhone(false);
    expect(within(screen.getByRole("complementary")).getByText("Delete Alps?")).toBeInTheDocument();
    const day = screen.getAllByTestId("day-card")[0];
    const fold = within(day).getAllByRole("button", { expanded: true })[0];
    await userEvent.click(fold);
    expect(screen.queryByRole("button", { name: "More actions for Stop 1" })).not.toBeInTheDocument();
    width.setPhone(true);
    expect(screen.queryByRole("button", { name: "More actions for Stop 1" })).not.toBeInTheDocument();
  });
});
