import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/utils";
import { server, sampleSettings } from "../../test/msw";
import ApiTokensSection from "./ApiTokensSection";
import CategoriesSection from "./CategoriesSection";
import FeaturesSection from "./FeaturesSection";
import MapSection from "./MapSection";
import PlaceSearchSection from "./PlaceSearchSection";
import TagsSection from "./TagsSection";
import TeamsSection from "./TeamsSection";
import UsersSection from "./UsersSection";

const user = { id: 1, username: "admin", role: "admin", preferred_team_id: null, disabled: false, created_at: "" };
const cases = [
  { what: "the categories", Section: CategoriesSection, url: "/api/categories", answer: [], after: "No categories yet." },
  { what: "the tags", Section: TagsSection, url: "/api/tags", answer: [], after: "No tags yet. Tags you add to places show up here." },
  { what: "the teams", Section: TeamsSection, url: "/api/teams", answer: [], after: "No teams yet." },
  { what: "the users", Section: UsersSection, url: "/api/users", answer: [user], after: "admin" },
  { what: "the API tokens", Section: ApiTokensSection, url: "/api/tokens", answer: [], after: "No API tokens yet." },
  { what: "the map settings", Section: MapSection, url: "/api/settings", answer: sampleSettings, after: "Default zoom" },
  { what: "the features", Section: FeaturesSection, url: "/api/settings", answer: sampleSettings, after: "Show weather on routes" },
  { what: "the place search settings", Section: PlaceSearchSection, url: "/api/settings", answer: sampleSettings, after: "Nominatim URL" },
];

describe.each(cases)("loading $what", ({ what, Section, url, answer, after }) => {
  it("shows a placeholder until the answer is there", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.get(url, async () => { await held; return HttpResponse.json(answer as object); }));
    renderWithProviders(<Section />);
    expect(await screen.findByRole("status")).toHaveTextContent(`Loading ${what}`);
    expect(screen.queryByText(after)).not.toBeInTheDocument();
    release();
    expect(await screen.findByText(after)).toBeInTheDocument();
    expect(screen.queryByText(`Loading ${what}`)).not.toBeInTheDocument();
  });

  it("says when it fails, and Retry works", async () => {
    let fail = true;
    server.use(http.get(url, () => (fail ? HttpResponse.json({ detail: "boom" }, { status: 500 }) : HttpResponse.json(answer as object))));
    renderWithProviders(<Section />);
    expect(await screen.findByText(`Couldn't load ${what}.`)).toBeInTheDocument();
    expect(screen.queryByText(after)).not.toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(after)).toBeInTheDocument();
  });
});
