import { beforeEach, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, stubMediaQueries } from "../../test/utils";
import { server } from "../../test/msw";
import SettingsModal from "../SettingsModal";

const user = (id: number, username: string, role = "member") => ({ id, username, role, preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" });

let tags: string[];
beforeEach(() => {
  tags = ["food", "walk"];
  const team = { id: 11, name: "Family", created_by: 1, member_ids: [1], created_at: "" };
  server.use(
    http.get("/api/categories", () => HttpResponse.json([11, 12].map((id) => ({ id, name: `Cat ${id}`, color: "#E1574C", icon: null, created_by: 1 })))),
    http.post("/api/categories", () => HttpResponse.json({}, { status: 201 })),
    http.patch("/api/categories/:id", () => HttpResponse.json({})),
    http.get("/api/teams", () => HttpResponse.json([team])),
    http.post("/api/teams", () => HttpResponse.json(team, { status: 201 })),
    http.patch("/api/teams/:id", () => HttpResponse.json(team)),
    http.get("/api/users", () => HttpResponse.json([user(1, "admin", "admin"), user(2, "bob")])),
    http.post("/api/users", () => HttpResponse.json(user(3, "cleo"), { status: 201 })),
    http.patch("/api/users/:id", () => HttpResponse.json(user(2, "bob"))),
    http.get("/api/tags", () => HttpResponse.json(tags.map((tag) => ({ tag, count: 1 })))),
    http.patch("/api/tags/rename", async ({ request }) => {
      tags = [((await request.json()) as { new: string }).new, "walk"];
      return HttpResponse.json(tags.map((tag) => ({ tag, count: 1 })));
    }),
    http.get("/api/tokens", () => HttpResponse.json([])),
    http.post("/api/tokens", () => HttpResponse.json({ id: 1, name: "x", token: "secret", prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null }, { status: 201 })),
  );
});

async function open(tab: string) {
  renderWithProviders(<SettingsModal onClose={() => {}} />);
  await userEvent.click(await screen.findByRole("button", { name: tab }));
}
async function press(name: string, nth = 0) {
  (await screen.findAllByRole("button", { name }))[nth].focus();
  await userEvent.keyboard("{Enter}");
}
const button = (name: string, nth = 0) => screen.getAllByRole("button", { name })[nth];
const focusOn = (get: () => HTMLElement) => waitFor(() => expect(get()).toHaveFocus());

const forms = [
  { what: "category", tab: "Categories", add: "+ Add category", field: "Category name", rows: 2 },
  { what: "team", tab: "Teams", add: "+ Add team", field: "Team name", rows: 1 },
];

describe.each(forms)("the focus around the $what form", ({ tab, add, field, rows }) => {
  it("goes to the first field, and back to the add button after Cancel", async () => {
    await open(tab);
    await press(add);
    await focusOn(() => screen.getByLabelText(field));
    await press("Cancel");
    await focusOn(() => button(add));
  });

  it("goes back to the add button after Save", async () => {
    await open(tab);
    await press(add);
    await userEvent.type(screen.getByLabelText(field), "New");
    await press("Save");
    await focusOn(() => button(add));
  });

  it("goes from Edit to the first field, and back after Save", async () => {
    await open(tab);
    await press("Edit", rows - 1);
    await focusOn(() => screen.getByLabelText(field));
    await press("Save");
    await focusOn(() => button("Edit", rows - 1));
  });
});

it("follows to the form when another category is opened in it", async () => {
  await open("Categories");
  await press("Edit", 0);
  await focusOn(() => screen.getByLabelText("Category name"));
  await press("Edit", 1);
  await focusOn(() => screen.getByLabelText("Category name"));
  await press("Cancel");
  await focusOn(() => button("Edit", 1));
});

describe("the focus around the user forms", () => {
  it("goes to the username, and back to the add button after Cancel", async () => {
    await open("Users");
    await press("+ Add user");
    await focusOn(() => screen.getByLabelText("Username"));
    await press("Cancel");
    await focusOn(() => button("+ Add user"));
  });

  it("goes back to the add button once the user is made", async () => {
    await open("Users");
    await press("+ Add user");
    await userEvent.type(screen.getByLabelText("Username"), "cleo");
    await userEvent.type(screen.getByLabelText("Password"), "long enough");
    await press("Create");
    await focusOn(() => button("+ Add user"));
  });

  it("goes to the new password, and back to the button after Save", async () => {
    await open("Users");
    await press("Reset password", 1);
    await focusOn(() => screen.getByLabelText("New password for bob"));
    await userEvent.type(screen.getByLabelText("New password for bob"), "long enough");
    await press("Save");
    await focusOn(() => button("Reset password", 1));
  });
});

describe("the focus around renaming a tag", () => {
  it("goes to the name, and back to Rename after Cancel", async () => {
    await open("Tags");
    await press("Rename food");
    await focusOn(() => screen.getByLabelText("New name for food"));
    await press("Cancel");
    await focusOn(() => button("Rename food"));
  });

  it("goes to Rename of the tag under its new name after Save", async () => {
    await open("Tags");
    await press("Rename food");
    await userEvent.clear(screen.getByLabelText("New name for food"));
    await userEvent.type(screen.getByLabelText("New name for food"), "eten");
    await press("Save");
    await focusOn(() => button("Rename eten"));
  });
});

it("goes to Copy for a new token, and to the name field after Done", async () => {
  await open("API access");
  await userEvent.type(await screen.findByLabelText("Token name"), "mcp");
  await press("Create token");
  await focusOn(() => button("Copy token"));
  await press("Done");
  await focusOn(() => screen.getByLabelText("Token name"));
});

it("goes to the name of the section while Retry loads it again", async () => {
  server.use(http.get("/api/tags", () => HttpResponse.json({}, { status: 500 }), { once: true }));
  await open("Tags");
  await press("Retry");
  await focusOn(() => button("Tags"));
});

it("goes to the form itself on a phone, where a field would open the keyboard", async () => {
  const restore = stubMediaQueries((q) => q === "(max-width: 768px)");
  try {
    await open("Categories");
    await press("+ Add category");
    await focusOn(() => screen.getByRole("group", { name: "New category" }));
    await press("Cancel");
    await focusOn(() => button("+ Add category"));
  } finally {
    restore();
  }
});
