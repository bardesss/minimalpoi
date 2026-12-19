import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, stubMediaQueries, stubPhoneWidth } from "../../test/utils";
import { sampleSettings, server } from "../../test/msw";
import SettingsModal from "../SettingsModal";

const user = (id: number, username: string, role = "member") => ({ id, username, role, preferred_team_id: null, disabled: false, created_at: "2026-06-23T00:00:00Z" });

beforeEach(() => {
  let settings: object = { ...sampleSettings, google_api_key_set: false, nominatim_url: null, cookie_secure: false, weather_enabled: false, map_tile_attribution: "Old credits" };
  const team = { id: 11, name: "Family", created_by: 1, member_ids: [1, 2], created_at: "" };
  server.use(
    http.get("/api/settings", () => HttpResponse.json(settings)),
    http.patch("/api/settings", async ({ request }) => {
      settings = { ...settings, ...((await request.json()) as object) };
      return HttpResponse.json(settings);
    }),
    http.get("/api/categories", () => HttpResponse.json([{ id: 11, name: "Food", color: "#E1574C", icon: null, created_by: 1 }])),
    http.post("/api/categories", () => HttpResponse.json({}, { status: 201 })),
    http.get("/api/teams", () => HttpResponse.json([team])),
    http.get("/api/teams/candidates", () => HttpResponse.json([user(1, "admin"), user(2, "bob")])),
    http.get("/api/users", () => HttpResponse.json([user(1, "admin", "admin"), user(2, "bob")])),
    http.get("/api/tags", () => HttpResponse.json([{ tag: "food", count: 1 }])),
    http.get("/api/tokens", () => HttpResponse.json([])),
  );
});
afterEach(() => localStorage.clear());

const settle = () => act(() => new Promise((done) => { setTimeout(done, 20); }));
const goBack = async () => {
  act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
  await settle();
};
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
const section = press;
const question = () => screen.queryByRole("group", { name: "Discard changes?" });

async function open() {
  const onClose = vi.fn();
  renderWithProviders(<SettingsModal onClose={onClose} />);
  const dialog = await screen.findByRole("dialog", { name: "Settings" });
  await screen.findByRole("button", { name: "Map" });
  // The dialog of the test before this one takes its history entry back one
  // task after it closed. Let that pass, or it swallows a Back below.
  await settle();
  return { onClose, dialog, backdrop: dialog.parentElement as HTMLElement };
}

async function retype(label: string | RegExp, text: string) {
  const field = await screen.findByLabelText(label);
  await userEvent.clear(field);
  if (text) await userEvent.type(field, text);
  return field;
}

const ATTRIBUTION = "Raster tile attribution";
async function changeMap() {
  await section("Map");
  return retype(ATTRIBUTION, "New credits");
}

describe("closing the settings with unsaved input", () => {
  const ways: [string, (backdrop: HTMLElement) => unknown][] = [
    ["the close button", () => press("Close")],
    ["Escape", () => userEvent.keyboard("{Escape}")],
    ["Back", goBack],
    ["a click outside", (backdrop) => userEvent.click(backdrop)],
  ];

  it.each(ways)("asks first on %s, and closes after Discard", async (_, close) => {
    const { onClose, backdrop } = await open();
    await changeMap();
    await close(backdrop);
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await press("Discard");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(ways)("closes at once on %s when nothing was changed", async (_, close) => {
    const { onClose, backdrop } = await open();
    await section("Map");
    await screen.findByLabelText(ATTRIBUTION);
    await close(backdrop);
    expect(question()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the text after Cancel, with the focus back in the field", async () => {
    const { onClose } = await open();
    const field = await changeMap();
    await userEvent.keyboard("{Escape}");
    expect(within(question()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(question()).not.toBeInTheDocument();
    expect(field).toHaveValue("New credits");
    expect(field).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("gives the focus to the name of the open section when a click outside took it away", async () => {
    const { backdrop } = await open();
    await changeMap();
    await userEvent.click(backdrop);
    await userEvent.keyboard("{Escape}");
    expect(question()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Map" })).toHaveFocus();
  });

  it("does not ask when another section is opened, and asks from there", async () => {
    const { onClose } = await open();
    await changeMap();
    await section("About");
    expect(question()).not.toBeInTheDocument();
    await press("Close");
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks as long as one of two sections has unsaved input", async () => {
    const { onClose } = await open();
    await changeMap();
    await section("Place search");
    await retype("Nominatim URL", "https://example.test");
    await press("Save place search");
    await screen.findByText("Place search saved");
    await press("Close");
    expect(question()).toBeInTheDocument();
    await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
    await section("Map");
    await press("Save map settings");
    await screen.findByText("Map settings saved");
    await press("Close");
    expect(question()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still asks after a save that failed", async () => {
    server.use(http.patch("/api/settings", () => HttpResponse.json({ detail: "No" }, { status: 500 })));
    const { onClose } = await open();
    await changeMap();
    await press("Save map settings");
    await screen.findByText("No");
    await press("Close");
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("takes the question away when the input is saved while it is asked", async () => {
    const { onClose } = await open();
    const field = await changeMap();
    await press("Close");
    await press("Save map settings");
    await waitFor(() => expect(question()).not.toBeInTheDocument());
    // It must not come back by itself.
    await userEvent.type(field, "!");
    expect(question()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("what counts as unsaved input", () => {
  const inputs: { what: string; tab: string; change: () => Promise<unknown>; undo: () => Promise<unknown> }[] = [
    { what: "a map setting", tab: "Map", change: () => retype(ATTRIBUTION, "New"), undo: () => retype(ATTRIBUTION, "Old credits") },
    { what: "a Google key", tab: "Place search", change: () => retype(/^Google API key/, "abc"), undo: () => retype(/^Google API key/, "") },
    { what: "a feature", tab: "Features & security", change: async () => userEvent.click(await screen.findByLabelText("Show weather on routes")), undo: async () => userEvent.click(screen.getByLabelText("Show weather on routes")) },
    { what: "a new category", tab: "Categories", change: async () => { await press("+ Add category"); await retype("Category name", "Bergh"); }, undo: () => retype("Category name", "") },
    { what: "the icon of a category", tab: "Categories", change: async () => { await press("Edit"); await userEvent.click(within(screen.getByRole("group", { name: "Edit category" })).getAllByRole("button")[0]); }, undo: () => press("Cancel") },
    { what: "a new team", tab: "Teams", change: async () => { await press("+ Add team"); await retype("Team name", "Crew"); }, undo: () => retype("Team name", "") },
    { what: "the members of a team", tab: "Teams", change: async () => { await press("Edit"); await userEvent.click(await screen.findByLabelText("Member admin")); }, undo: () => userEvent.click(screen.getByLabelText("Member admin")) },
    { what: "a tag", tab: "Tags", change: async () => { await press("Rename food"); await retype("New name for food", "meals"); }, undo: () => retype("New name for food", "food") },
    { what: "a new user", tab: "Users", change: async () => { await press("+ Add user"); await retype("Username", "cleo"); }, undo: () => press("Cancel") },
    { what: "a new password", tab: "Users", change: async () => { await userEvent.click((await screen.findAllByRole("button", { name: "Reset password" }))[1]); await retype("New password for bob", "secret"); }, undo: () => retype("New password for bob", "") },
    { what: "a token name", tab: "API access", change: () => retype("Token name", "Desktop"), undo: () => retype("Token name", "") },
  ];

  it.each(inputs)("$what: asks, and no longer once it is undone", async ({ tab, change, undo }) => {
    const { onClose } = await open();
    await section(tab);
    await change();
    await press("Close");
    expect(question()).toBeInTheDocument();
    await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
    await undo();
    await press("Close");
    expect(question()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    { what: "category", tab: "Categories", button: "Edit" },
    { what: "team", tab: "Teams", button: "Edit" },
    { what: "tag", tab: "Tags", button: "Rename food" },
    { what: "user", tab: "Users", button: "+ Add user" },
  ])("a $what form that was only opened does not", async ({ tab, button }) => {
    const { onClose } = await open();
    await section(tab);
    await press(button);
    await press("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a new user that was cancelled is not there the next time", async () => {
    await open();
    await section("Users");
    await press("+ Add user");
    await retype("Username", "cleo");
    await retype("Password", "secret");
    await press("Cancel");
    await press("+ Add user");
    expect(screen.getByLabelText("Username")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("a form that was saved does not", async () => {
    const { onClose } = await open();
    await section("Categories");
    await press("+ Add category");
    await retype("Category name", "Bergh");
    await press("Save");
    await screen.findByText("Category saved");
    await press("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("closing the settings with unsaved input on a phone", () => {
  let restore: () => void;
  beforeEach(() => { restore = stubMediaQueries((q) => q.includes("max-width: 768px")); });
  afterEach(() => restore());

  it("goes back to the list without asking, and asks on the next Back", async () => {
    const { onClose } = await open();
    const field = await changeMap();
    await goBack();
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(question()).not.toBeInTheDocument();
    await goBack();
    expect(question()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Map" })).toHaveFocus();
    await section("Map");
    expect(field).toHaveValue("New credits");
    // Back still works after it was used up by the question.
    await goBack();
    await goBack();
    await press("Discard");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks on the close button inside a section, and Back then stays with the question", async () => {
    const { onClose } = await open();
    await changeMap();
    await press("Close");
    expect(question()).toBeInTheDocument();
    await goBack();
    expect(screen.getByRole("heading", { name: "Map" })).toBeInTheDocument();
    expect(within(question()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes at once on Back from the list when nothing was changed", async () => {
    const { onClose } = await open();
    await goBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it("keeps the question when the phone is turned", async () => {
  const width = stubPhoneWidth(true);
  try {
    await open();
    await changeMap();
    await press("Close");
    width.setPhone(false);
    expect(question()).toBeInTheDocument();
  } finally {
    width.restore();
  }
});

describe("opening another row while a form holds unsaved input", () => {
  beforeEach(() => {
    const cat = (id: number, name: string) => ({ id, name, color: "#E1574C", icon: null, created_by: 1 });
    const team = (id: number, name: string) => ({ id, name, created_by: 1, member_ids: [1], created_at: "" });
    server.use(
      http.get("/api/categories", () => HttpResponse.json([cat(11, "Food"), cat(12, "Walks")])),
      http.patch("/api/categories/:id", () => HttpResponse.json(cat(11, "Food"))),
      http.get("/api/teams", () => HttpResponse.json([team(11, "Family"), team(12, "Friends")])),
      http.get("/api/tags", () => HttpResponse.json([{ tag: "food", count: 1 }, { tag: "walk", count: 1 }])),
    );
  });

  const all = (name: string) => screen.findAllByRole("button", { name });
  const rows = [
    { what: "category", tab: "Categories", opener: async (n: number) => (await all("Edit"))[n], field: ["Category name", "Category name"], second: "Walks" },
    { what: "team", tab: "Teams", opener: async (n: number) => (await all("Edit"))[n], field: ["Team name", "Team name"], second: "Friends" },
    { what: "tag", tab: "Tags", opener: (n: number) => screen.findByRole("button", { name: ["Rename food", "Rename walk"][n] }), field: ["New name for food", "New name for walk"], second: "walk" },
    { what: "password", tab: "Users", opener: async (n: number) => (await all("Reset password"))[n], field: ["New password for admin", "New password for bob"], second: "" },
  ];

  describe.each(rows)("$what", ({ tab, opener, field, second }) => {
    it("asks, and Discard opens the other one with the focus in it", async () => {
      await open();
      await section(tab);
      await userEvent.click(await opener(0));
      await retype(field[0], "typed");
      await userEvent.click(await opener(1));
      expect(question()).toBeInTheDocument();
      expect(screen.getByLabelText(field[0])).toHaveValue("typed");
      await press("Discard");
      expect(question()).not.toBeInTheDocument();
      expect(screen.getByLabelText(field[1])).toHaveValue(second);
      await waitFor(() => expect(screen.getByLabelText(field[1])).toHaveFocus());
      // The new form starts clean.
      await press("Close");
      expect(question()).not.toBeInTheDocument();
    });

    it("keeps what was typed after Cancel, with the focus on the button that was pressed", async () => {
      await open();
      await section(tab);
      await userEvent.click(await opener(0));
      await retype(field[0], "typed");
      const pressed = await opener(1);
      await userEvent.click(pressed);
      await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
      expect(question()).not.toBeInTheDocument();
      expect(screen.getByLabelText(field[0])).toHaveValue("typed");
      expect(pressed).toHaveFocus();
    });

    it("does not ask when nothing was typed", async () => {
      await open();
      await section(tab);
      await userEvent.click(await opener(0));
      await screen.findByLabelText(field[0]);
      await userEvent.click(await opener(1));
      expect(question()).not.toBeInTheDocument();
      expect(screen.getByLabelText(field[1])).toHaveValue(second);
    });
  });

  it("does not hold on to the form of a user that was deleted", async () => {
    let users = [user(1, "admin", "admin"), user(2, "bob"), user(3, "cleo")];
    server.use(
      http.get("/api/users", () => HttpResponse.json(users)),
      http.delete("/api/users/2", () => { users = users.filter((u) => u.id !== 2); return new HttpResponse(null, { status: 204 }); }),
    );
    await open();
    await section("Users");
    await userEvent.click((await all("Reset password"))[1]);
    await retype("New password for bob", "typed");
    await press("Delete bob");
    await press("Delete user");
    await waitFor(() => expect(screen.queryByLabelText("New password for bob")).not.toBeInTheDocument());
    await userEvent.click((await all("Reset password"))[1]);
    expect(screen.getByLabelText("New password for cleo")).toHaveValue("");
  });

  it("opens the row that was pressed last", async () => {
    server.use(http.get("/api/tags", () => HttpResponse.json(["food", "walk", "view"].map((tag) => ({ tag, count: 1 })))));
    await open();
    await section("Tags");
    await press("Rename food");
    await retype("New name for food", "typed");
    await press("Rename walk");
    await press("Rename view");
    expect(within(question()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await press("Discard");
    expect(screen.getByLabelText("New name for view")).toBeInTheDocument();
  });
});

describe("closing the settings with a new token in view", () => {
  const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  let tokens: { id: number; name: string }[];
  beforeEach(() => {
    tokens = [];
    const read = (t: { id: number; name: string }) => ({ ...t, prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null });
    server.use(
      http.get("/api/tokens", () => HttpResponse.json(tokens.map(read))),
      http.post("/api/tokens", async ({ request }) => {
        const t = { id: tokens.length + 1, name: ((await request.json()) as { name: string }).name };
        tokens = [...tokens, t];
        return HttpResponse.json({ ...read(t), token: `secret-${t.id}` }, { status: 201 });
      }),
      http.delete("/api/tokens/:id", ({ params }) => {
        tokens = tokens.filter((t) => t.id !== Number(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
  });
  afterEach(() => {
    if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  });

  const hides = () => screen.queryByRole("group", { name: "Close and hide the new token?" });
  async function createToken() {
    const opened = await open();
    await section("API access");
    await retype("Token name", "Desktop");
    await press("Create token");
    await screen.findByText("secret-1");
    return opened;
  }

  it("asks in its own words, and closes after Close anyway", async () => {
    const { onClose } = await createToken();
    await press("Close");
    expect(hides()).toHaveAccessibleDescription("The token was saved, but it can't be shown again. Make sure you have copied it.");
    expect(question()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await press("Close anyway");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("also says so when there is unsaved input, and only asks about that once the token is done", async () => {
    await createToken();
    await changeMap();
    await press("Close");
    expect(hides()).toHaveAccessibleDescription(/have copied it\. Changes you did not save are dropped too\.$/);
    await userEvent.click(within(hides()!).getByRole("button", { name: "Cancel" }));
    await section("API access");
    await press("Done");
    await press("Close");
    expect(hides()).not.toBeInTheDocument();
    expect(question()).toBeInTheDocument();
  });

  it("does not ask once the token was copied, also when the URL was copied after it", async () => {
    const { onClose } = await createToken();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } });
    await press("Copy token");
    await press("Copy MCP server URL");
    await press("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not ask once the whole token was selected and copied by hand", async () => {
    const { onClose } = await createToken();
    const code = screen.getByText("secret-1");
    const selected = vi.spyOn(window, "getSelection");
    selected.mockReturnValue({ toString: () => "secr" } as Selection);
    fireEvent.copy(code);
    await press("Close");
    expect(hides()).toBeInTheDocument();
    selected.mockReturnValue({ toString: () => "secret-1" } as Selection);
    fireEvent.copy(code);
    selected.mockRestore();
    expect(hides()).not.toBeInTheDocument();
    await press("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still asks when copying failed", async () => {
    await createToken();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    await press("Copy token");
    await press("Close");
    expect(hides()).toBeInTheDocument();
  });

  it("takes the token away when it is revoked", async () => {
    const { onClose } = await createToken();
    await press("Revoke Desktop");
    await press("Revoke token");
    await waitFor(() => expect(screen.queryByText("secret-1")).not.toBeInTheDocument());
    await press("Close");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before another new token takes its place", async () => {
    await createToken();
    await retype("Token name", "Laptop");
    await press("Create token");
    const asks = screen.getByRole("group", { name: "Create another and hide this token?" });
    expect(tokens).toHaveLength(1);
    await userEvent.click(within(asks).getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("secret-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create token" })).toHaveFocus();
    await press("Create token");
    await press("Create anyway");
    expect(await screen.findByText("secret-2")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Copy token" })).toHaveFocus());
    await press("Close");
    expect(hides()).toBeInTheDocument();
  });
});
