import { afterEach, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, stubMediaQueries } from "../../test/utils";
import { server } from "../../test/msw";
import SettingsModal from "../SettingsModal";

afterEach(() => localStorage.clear());

const user = (id: number, username: string, role = "member") => ({ id, username, role, preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" });
const admin = user(1, "admin", "admin");

interface Item { id: number | string; name: string }
const three: Item[] = [{ id: 11, name: "Anna" }, { id: 12, name: "Bob" }, { id: 13, name: "Cleo" }];

const cases = [
  {
    what: "category", tab: "Categories", url: "/api/categories", verb: "Delete", confirm: "Delete category", whenEmpty: "+ Add category",
    items: three, body: (i: Item): object => ({ ...i, color: "#E1574C", icon: null, created_by: 1 }),
  },
  {
    what: "tag", tab: "Tags", url: "/api/tags", verb: "Delete", confirm: "Delete tag", whenEmpty: "Tags",
    items: three.map((i) => ({ id: i.name, name: i.name })), body: (i: Item): object => ({ tag: i.name, count: 1 }),
  },
  {
    what: "team", tab: "Teams", url: "/api/teams", verb: "Delete", confirm: "Delete team", whenEmpty: "+ Add team",
    items: three, body: (i: Item): object => ({ ...i, created_by: 1, member_ids: [1], created_at: "" }),
  },
  {
    what: "user", tab: "Users", url: "/api/users", verb: "Delete", confirm: "Delete user", whenEmpty: "+ Add user",
    items: three, body: (i: Item): object => user(i.id as number, i.name),
  },
  {
    what: "token", tab: "API access", url: "/api/tokens", verb: "Revoke", confirm: "Revoke token", whenEmpty: "API access",
    items: three, body: (i: Item): object => ({ ...i, prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null }),
  },
];

describe.each(cases)("the focus after deleting a $what", ({ tab, url, verb, confirm, whenEmpty, items, body }) => {
  async function open(start: Item[]) {
    let now = start;
    server.use(
      // The only admin cannot be deleted, so that row is skipped.
      http.get(url, () => HttpResponse.json([...(url === "/api/users" ? [admin] : []), ...now.map(body)])),
      http.delete(`${url}/:id`, ({ params }) => { now = now.filter((i) => String(i.id) !== params.id); return HttpResponse.json([]); }),
    );
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: tab }));
  }
  async function remove(name: string) {
    (await screen.findByRole("button", { name: `${verb} ${name}` })).focus();
    await userEvent.keyboard("{Enter}");
    screen.getByRole("button", { name: confirm }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("button", { name: `${verb} ${name}` })).not.toBeInTheDocument());
  }

  it("goes to the next row", async () => {
    await open(items);
    await remove("Bob");
    await waitFor(() => expect(screen.getByRole("button", { name: `${verb} Cleo` })).toHaveFocus());
  });

  it("goes to the previous row after the last one", async () => {
    await open(items);
    await remove("Cleo");
    await waitFor(() => expect(screen.getByRole("button", { name: `${verb} Bob` })).toHaveFocus());
  });

  it("goes to the add button, or to the name of the section, after the only one", async () => {
    await open([items[0]]);
    await remove("Anna");
    await waitFor(() => expect(screen.getByRole("button", { name: whenEmpty })).toHaveFocus());
  });
});

it("stays where the user went while the server was busy", async () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let tags = ["food", "walk"];
  server.use(
    http.get("/api/tags", () => HttpResponse.json(tags.map((tag) => ({ tag, count: 1 })))),
    http.delete("/api/tags/food", async () => { await held; tags = ["walk"]; return HttpResponse.json([]); }),
  );
  renderWithProviders(<SettingsModal onClose={() => {}} />);
  await userEvent.click(await screen.findByRole("button", { name: "Tags" }));
  await userEvent.click(await screen.findByRole("button", { name: "Delete food" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete tag" }));
  screen.getByRole("button", { name: "Close" }).focus();
  release();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Delete food" })).not.toBeInTheDocument());
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
});

it("goes to the way back on a phone, where the list of sections is away", async () => {
  const restore = stubMediaQueries((q) => q === "(max-width: 768px)");
  try {
    let tags = ["food"];
    server.use(
      http.get("/api/tags", () => HttpResponse.json(tags.map((tag) => ({ tag, count: 1 })))),
      http.delete("/api/tags/food", () => { tags = []; return HttpResponse.json([]); }),
    );
    renderWithProviders(<SettingsModal onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Tags" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete food" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete tag" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to settings" })).toHaveFocus());
  } finally {
    restore();
  }
});
