import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/utils";
import { server, samplePois } from "../../test/msw";
import ApiTokensSection from "./ApiTokensSection";
import CategoriesSection from "./CategoriesSection";
import TagsSection from "./TagsSection";
import TeamsSection from "./TeamsSection";
import UsersSection from "./UsersSection";

const admin = { id: 1, username: "admin", role: "admin", preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" };

const cases = [
  {
    what: "category", Section: CategoriesSection, trigger: "Delete Restaurants", url: "/api/categories/1",
    question: "Delete Restaurants?", detail: "1 place becomes uncategorized.", confirm: "Delete category",
  },
  {
    what: "tag", Section: TagsSection, trigger: "Delete food", url: "/api/tags/food",
    question: "Remove “food” from 14 places?", detail: "The places stay.", confirm: "Delete tag",
  },
  {
    what: "team", Section: TeamsSection, trigger: "Delete Family", url: "/api/teams/4",
    question: "Delete Family?", detail: "Its routes stay, but only their owner and admins can edit them.", confirm: "Delete team",
  },
  {
    what: "user", Section: UsersSection, trigger: "Delete anna", url: "/api/users/2",
    question: "Delete anna?", detail: "Deletes their ratings, comments and API tokens. Their places, routes and teams stay.", confirm: "Delete user",
  },
  {
    what: "token", Section: ApiTokensSection, trigger: "Revoke Claude Desktop", url: "/api/tokens/5",
    question: "Revoke Claude Desktop?", detail: "Anything using it stops working at once.", confirm: "Revoke token",
  },
];

afterEach(() => vi.restoreAllMocks());

describe.each(cases)("deleting a $what", ({ Section, trigger, url, question, detail, confirm }) => {
  async function arm(status = 200) {
    const asked = vi.fn();
    const browserConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
      http.get("/api/pois", () => HttpResponse.json(samplePois)),
      http.get("/api/tags", () => HttpResponse.json([{ tag: "food", count: 14 }])),
      http.get("/api/teams", () => HttpResponse.json([{ id: 4, name: "Family", created_by: 1, member_ids: [1], created_at: "" }])),
      http.get("/api/users", () => HttpResponse.json([admin, { ...admin, id: 2, username: "anna", role: "member" }])),
      http.get("/api/tokens", () => HttpResponse.json([{ id: 5, name: "Claude Desktop", prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null }])),
      http.delete(url, () => { asked(); return status === 200 ? HttpResponse.json([]) : HttpResponse.json({ detail: "boom" }, { status }); }),
    );
    renderWithProviders(<Section />);
    await userEvent.click(await screen.findByRole("button", { name: trigger }));
    const bar = await screen.findByRole("group", { name: question });
    return { asked, bar, browserConfirm };
  }

  it("says what goes, and asks the server only after the confirmation", async () => {
    const { asked, bar, browserConfirm } = await arm();
    await waitFor(() => expect(bar).toHaveAccessibleDescription(detail));
    expect(asked).not.toHaveBeenCalled();
    await userEvent.click(within(bar).getByRole("button", { name: confirm }));
    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByRole("group", { name: question })).not.toBeInTheDocument());
    expect(browserConfirm).not.toHaveBeenCalled();
  });

  it("changes nothing on Cancel", async () => {
    const { asked, bar } = await arm();
    await userEvent.click(within(bar).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: question })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: trigger })).toHaveFocus();
    expect(asked).not.toHaveBeenCalled();
  });

  it("stays open with the reason when the server refuses", async () => {
    const { bar } = await arm(500);
    await userEvent.click(within(bar).getByRole("button", { name: confirm }));
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(bar).toBeInTheDocument();
  });
});
