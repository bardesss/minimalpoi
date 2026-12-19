import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import RequireAuth from "../auth/RequireAuth";
import { renderWithProviders, stubPhoneWidth } from "../test/utils";
import { server } from "../test/msw";
import AppShell from "./AppShell";

vi.mock("./MapView", () => ({ default: () => null }));

type User = ReturnType<typeof userEvent.setup>;

let view: ReturnType<typeof stubPhoneWidth>;
beforeEach(() => { view = stubPhoneWidth(true); });
afterEach(() => view.restore());

const field = () => screen.getByPlaceholderText(/share a comment/i);
const stars = () => screen.getAllByRole("button", { name: /^Rate / }).filter((b) => b.textContent === "★").length;
const anyStars = () => waitFor(() => expect(stars()).toBe(0));

/** A server that remembers the review of Café Modern. */
function serve(start: { rating: number; text: string } | null) {
  let rating = start?.rating ?? null;
  let text = start?.text ?? null;
  const posted: string[] = [];
  const visit = () => ({ poi_id: 1, user_id: 1, team_id: null, rating });
  const comment = () => ({ id: 9, poi_id: 1, user_id: 1, username: "admin", text, created_at: "2026-06-26T00:00:00Z" });
  server.use(
    http.get("/api/pois/1/visits", () => HttpResponse.json(rating == null ? [] : [visit()])),
    http.get("/api/pois/1/comments", () => HttpResponse.json(text == null ? [] : [comment()])),
    http.put("/api/pois/1/visit", async ({ request }) => { rating = ((await request.json()) as { rating: number }).rating; return HttpResponse.json(visit()); }),
    http.post("/api/pois/1/comments", async ({ request }) => { text = ((await request.json()) as { text: string }).text; posted.push(text); return HttpResponse.json(comment(), { status: 201 }); }),
    http.patch("/api/pois/1/comments/:id", async ({ request }) => { text = ((await request.json()) as { text: string }).text; return HttpResponse.json(comment()); }),
    http.delete("/api/pois/1/visit", () => { rating = null; return new HttpResponse(null, { status: 204 }); }),
    http.delete("/api/pois/1/comments/:id", () => { text = null; return new HttpResponse(null, { status: 204 }); }),
  );
  return { posted };
}

async function openPlace(user: User, name = "Café Modern") {
  await user.click(await screen.findByText(name));
  await screen.findByRole("heading", { name });
}

async function draft(user: User) {
  await user.click(await screen.findByRole("button", { name: "Rate 4" }));
  await user.type(field(), "Good soup");
}

describe("a review that is not saved yet, when a phone is turned", () => {
  it.each([["portrait to landscape", true], ["landscape to portrait", false]])("keeps the stars and the text: %s", async (_, phone) => {
    view.setPhone(phone);
    serve(null);
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await draft(user);
    view.setPhone(!phone);
    expect(field()).toHaveValue("Good soup");
    expect(stars()).toBe(4);
    view.setPhone(phone);
    expect(field()).toHaveValue("Good soup");
    expect(stars()).toBe(4);
  });

  it.each([["portrait to landscape", true], ["landscape to portrait", false]])("keeps the edit form open with what was changed: %s", async (_, phone) => {
    view.setPhone(phone);
    serve({ rating: 2, text: "Fine" });
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await user.click(await screen.findByRole("button", { name: "Edit review" }));
    await user.type(field(), ", now better");
    await user.click(screen.getByRole("button", { name: "Rate 5" }));
    view.setPhone(!phone);
    expect(field()).toHaveValue("Fine, now better");
    expect(stars()).toBe(5);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("saves what was typed before the turn", async () => {
    const { posted } = serve(null);
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await draft(user);
    view.setPhone(false);
    await user.click(screen.getByRole("button", { name: "Save review" }));
    await screen.findByRole("button", { name: "Edit review" });
    expect(await screen.findByText("Good soup", { selector: "div" })).toBeInTheDocument();
    expect(posted).toEqual(["Good soup"]);
  });

  it("finishes a save that was under way, and does not offer to save again", async () => {
    const { posted } = serve(null);
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    let saved = false;
    server.use(
      http.put("/api/pois/1/visit", async () => { await held; saved = true; return HttpResponse.json({ poi_id: 1, user_id: 1, team_id: null, rating: 4 }); }),
      http.get("/api/pois/1/visits", () => HttpResponse.json(saved ? [{ poi_id: 1, user_id: 1, team_id: null, rating: 4 }] : [])),
    );
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await draft(user);
    await user.click(screen.getByRole("button", { name: "Save review" }));
    view.setPhone(false);
    const save = screen.getByRole("button", { name: "Save review" });
    expect(save).toHaveAttribute("aria-busy", "true");
    await user.click(save);
    answer();
    await screen.findByRole("button", { name: "Edit review" });
    expect(await screen.findByText("Good soup", { selector: "div" })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/share a comment/i)).not.toBeInTheDocument();
    expect(posted).toEqual(["Good soup"]);
  });
});

describe("a review draft is gone after", () => {
  async function start(review: Parameters<typeof serve>[0]) {
    serve(review);
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    return user;
  }

  it("saving, so a turn shows the review", async () => {
    const user = await start({ rating: 2, text: "Fine" });
    await user.click(await screen.findByRole("button", { name: "Edit review" }));
    await user.type(field(), " indeed");
    await user.click(screen.getByRole("button", { name: "Save review" }));
    await screen.findByText("Fine indeed", { selector: "div" });
    view.setPhone(false);
    expect(screen.getByText("Fine indeed")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/share a comment/i)).not.toBeInTheDocument();
  });

  it("Cancel, so a turn shows the review as it was", async () => {
    const user = await start({ rating: 2, text: "Fine" });
    await user.click(await screen.findByRole("button", { name: "Edit review" }));
    await user.type(field(), " indeed");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    view.setPhone(false);
    expect(screen.getByText("Fine")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit review" }));
    expect(field()).toHaveValue("Fine");
  });

  it("deleting the review", async () => {
    const user = await start(null);
    await draft(user);
    await user.click(screen.getByRole("button", { name: "Save review" }));
    await user.click(await screen.findByRole("button", { name: "Delete review" }));
    await user.click(screen.getAllByRole("button", { name: "Delete review" })[1]);
    await screen.findByPlaceholderText(/share a comment/i);
    expect(field()).toHaveValue("");
    expect(stars()).toBe(0);
    view.setPhone(false);
    expect(field()).toHaveValue("");
    expect(stars()).toBe(0);
  });

  it("closing the place", async () => {
    const user = await start(null);
    await draft(user);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await openPlace(user);
    await anyStars();
    expect(field()).toHaveValue("");
  });

  it("opening another place and coming back", async () => {
    view.setPhone(false);
    const user = await start(null);
    await draft(user);
    await openPlace(user, "Vondelpark");
    await anyStars();
    expect(field()).toHaveValue("");
    await user.click(screen.getByText("Café Modern"));
    await screen.findByRole("heading", { name: "Café Modern" });
    expect(field()).toHaveValue("");
    expect(stars()).toBe(0);
  });

  it("signing out", async () => {
    serve(null);
    function Login() {
      const { user, signIn } = useAuth();
      return user ? <Navigate to="/" /> : <button onClick={() => signIn("admin", "good")}>Sign in</button>;
    }
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/" element={<RequireAuth><AppShell /></RequireAuth>} />
        <Route path="/login" element={<Login />} />
      </Routes>,
    );
    await openPlace(user);
    await draft(user);
    view.setPhone(false);
    await user.click(screen.getByRole("button", { name: /account/i }));
    await user.click(await screen.findByRole("menuitem", { name: /(log|sign) ?out/i }));
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    await openPlace(user);
    await anyStars();
    expect(field()).toHaveValue("");
  });
});

describe("an open question in the details, when a phone is turned", () => {
  it("keeps asking about the place, and Cancel goes back to its menu", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete place" }));
    view.setPhone(false);
    const question = screen.getByRole("group", { name: "Delete Café Modern?" });
    await user.click(within(question).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus();
  });

  it("keeps asking about the review, and Cancel keeps the focus in the reviews", async () => {
    serve({ rating: 2, text: "Fine" });
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await user.click(await screen.findByRole("button", { name: "Delete review" }));
    view.setPhone(false);
    const question = screen.getByRole("group", { name: "Delete your rating and comment?" });
    await user.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("group", { name: "Reviews" })).toHaveFocus());
  });

  it("does not carry over to another place", async () => {
    view.setPhone(false);
    const user = userEvent.setup();
    renderWithProviders(<AppShell />);
    await openPlace(user);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete place" }));
    await openPlace(user, "Vondelpark");
    expect(screen.queryByText(/^Delete .*\?$/)).not.toBeInTheDocument();
    await user.click(screen.getByText("Café Modern"));
    await screen.findByRole("heading", { name: "Café Modern" });
    expect(screen.queryByText(/^Delete .*\?$/)).not.toBeInTheDocument();
  });
});
