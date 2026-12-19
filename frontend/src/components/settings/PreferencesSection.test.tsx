import { expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import PreferencesSection from "./PreferencesSection";
import TeamsSection from "./TeamsSection";

const teams = [{ id: 11, name: "Family", created_by: 1, member_ids: [1] }, { id: 12, name: "Not mine", created_by: 2, member_ids: [2] }];

it("sets the preferred team, out of the teams you are in", async () => {
  let sent: unknown;
  server.use(
    http.get("/api/teams", () => HttpResponse.json(teams)),
    http.patch("/api/auth/me/preferences", async ({ request }) => { sent = await request.json(); return HttpResponse.json({}); }),
  );
  renderWithProviders(<PreferencesSection />);
  await screen.findByRole("option", { name: "Family" });
  expect(screen.queryByRole("option", { name: "Not mine" })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText(/preferred team/i), "Family");
  await waitFor(() => expect(sent).toEqual({ preferred_team_id: 11 }));
});

it("is no longer part of the teams", async () => {
  server.use(http.get("/api/teams", () => HttpResponse.json(teams)));
  renderWithProviders(<TeamsSection />);
  await screen.findByText("Family");
  expect(screen.queryByLabelText(/preferred team/i)).not.toBeInTheDocument();
});
