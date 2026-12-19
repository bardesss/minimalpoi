import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/utils";
import { server } from "../../test/msw";
import ApiTokensSection from "./ApiTokensSection";
import CategoriesSection from "./CategoriesSection";
import TagsSection from "./TagsSection";
import TeamsSection from "./TeamsSection";
import UsersSection from "./UsersSection";

const name = "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogoch";

it.each([
  ["team", TeamsSection, "/api/teams", { id: 1, name, created_by: 1, member_ids: [1], created_at: "" }],
  ["category", CategoriesSection, "/api/categories", { id: 1, name, color: "#E1574C", icon: null, created_by: 1 }],
  ["tag", TagsSection, "/api/tags", { tag: name, count: 1 }],
  ["user", UsersSection, "/api/users", { id: 2, username: name, role: "member", preferred_team_id: null, disabled: false, created_at: "" }],
  ["token", ApiTokensSection, "/api/tokens", { id: 1, name, prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null }],
])("breaks a long %s name, and gives it room before the buttons", async (_what, Section, url, item) => {
  server.use(http.get(url, () => HttpResponse.json([item])));
  renderWithProviders(<Section />);
  const shown = await screen.findByText((_, el) => el?.tagName === "SPAN" && el.textContent!.startsWith(name));
  expect(shown).toHaveStyle({ overflowWrap: "anywhere", flex: "1 1 120px" });
});
