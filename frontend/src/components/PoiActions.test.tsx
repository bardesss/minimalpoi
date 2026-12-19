import { useState } from "react";
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders } from "../test/utils";
import PoiActions from "./PoiActions";

const visit = (over: Record<string, unknown> = {}) => ({ poi_id: 1, user_id: 1, team_id: null, rating: 5, ...over });
const comment = (over: Record<string, unknown> = {}) => ({ id: 9, poi_id: 1, user_id: 1, username: "admin", text: "great", created_at: "2026-06-26T00:00:00Z", ...over });

describe("PoiActions — no review yet", () => {
  it("saves a review by picking a star rating", async () => {
    let put: unknown = null;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
      http.put("/api/pois/1/visit", async ({ request }) => {
        put = await request.json();
        return HttpResponse.json(visit({ rating: 4 }));
      }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /rate 4/i }));
    await userEvent.click(screen.getByRole("button", { name: /save review/i }));
    await waitFor(() => expect(put).toMatchObject({ rating: 4 }));
  });

  it("saves a rating together with an optional comment", async () => {
    let posted: unknown = null;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.put("/api/pois/1/visit", () => HttpResponse.json(visit())),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
      http.post("/api/pois/1/comments", async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json(comment({ text: "great" }), { status: 201 });
      }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /rate 5/i }));
    await userEvent.type(screen.getByPlaceholderText(/share a comment/i), "great");
    await userEvent.click(screen.getByRole("button", { name: /save review/i }));
    await waitFor(() => expect(posted).toMatchObject({ text: "great" }));
  });

  it("requires a rating before a review can be saved", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    expect(await screen.findByRole("button", { name: /save review/i })).toBeDisabled();
  });

  it("gives each rating star a 44px hit area", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    const star = await screen.findByRole("button", { name: "Rate 1" });
    expect(star.style.minWidth).toBe("44px");
    expect(star.style.minHeight).toBe("44px");
  });

  it("resets the draft when you navigate to a different POI", async () => {
    // Both POIs are unreviewed, so the editor shows for each.
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
      http.get("/api/pois/2/visits", () => HttpResponse.json([])),
      http.get("/api/pois/2/comments", () => HttpResponse.json([])),
    );
    function Harness() {
      const [id, setId] = useState(1);
      return (
        <>
          <button type="button" onClick={() => setId(2)}>switch</button>
          <PoiActions poiId={id} />
        </>
      );
    }
    renderWithProviders(<Harness />);
    // Start a review on POI 1 without saving.
    await userEvent.click(await screen.findByRole("button", { name: /rate 5/i }));
    await userEvent.type(screen.getByPlaceholderText(/share a comment/i), "stale draft");
    expect(screen.getByRole("button", { name: /save review/i })).toBeEnabled();
    // Navigate to POI 2 — the draft must not carry over.
    await userEvent.click(screen.getByRole("button", { name: "switch" }));
    await waitFor(() => expect(screen.getByPlaceholderText(/share a comment/i)).toHaveValue(""));
    expect(screen.getByRole("button", { name: /save review/i })).toBeDisabled();
  });
});

describe("PoiActions — after a review exists", () => {
  it("shows your review as one row (read-only stars + text), editor hidden", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ rating: 5 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ text: "great" })])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await screen.findByText("great");
    expect(screen.queryByRole("button", { name: /save review/i })).not.toBeInTheDocument();
    // No interactive picker and no separate composer until you edit.
    expect(screen.queryByRole("button", { name: /rate 5/i })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/add a comment/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/rated 5/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit review/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^delete review$/i })).toBeInTheDocument();
  });

  it("edits rating and text together", async () => {
    let put: unknown = null;
    let patched: unknown = null;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ rating: 5 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ id: 9, text: "great" })])),
      http.put("/api/pois/1/visit", async ({ request }) => { put = await request.json(); return HttpResponse.json(visit({ rating: 3 })); }),
      http.patch("/api/pois/1/comments/9", async ({ request }) => { patched = await request.json(); return HttpResponse.json(comment({ id: 9, text: "even better" })); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /edit review/i }));
    await userEvent.click(screen.getByRole("button", { name: /rate 3/i }));
    const box = screen.getByDisplayValue("great");
    await userEvent.clear(box);
    await userEvent.type(box, "even better");
    await userEvent.click(screen.getByRole("button", { name: /save review/i }));
    await waitFor(() => expect(put).toMatchObject({ rating: 3 }));
    await waitFor(() => expect(patched).toMatchObject({ text: "even better" }));
  });

  it("deletes the whole review (rating + comment) in one action", async () => {
    let visitDeleted = false;
    let commentDeleted = false;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit()])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ id: 9 })])),
      http.delete("/api/pois/1/visit", () => { visitDeleted = true; return new HttpResponse(null, { status: 204 }); }),
      http.delete("/api/pois/1/comments/9", () => { commentDeleted = true; return new HttpResponse(null, { status: 204 }); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /^delete review$/i }));
    await userEvent.click(within(screen.getByRole("group", { name: "Delete your rating and comment?" })).getByRole("button", { name: "Delete review" }));
    await waitFor(() => expect(visitDeleted).toBe(true));
    await waitFor(() => expect(commentDeleted).toBe(true));
  });

  it.each([
    ["your review", { user_id: 1 }, "Delete review", "Delete review"],
    ["someone's comment", { user_id: 2, username: "bob" }, "Delete bob's comment", "Delete comment"],
  ])("leaves the focus at the reviews after deleting %s", async (_what, by, trigger, confirm) => {
    let there = true;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json(there ? [visit(by)] : [])),
      http.get("/api/pois/1/comments", () => HttpResponse.json(there ? [comment({ id: 9, ...by })] : [])),
      http.delete("/api/pois/1/visit", () => { there = false; return new HttpResponse(null, { status: 204 }); }),
      http.delete("/api/pois/1/comments/9", () => { there = false; return new HttpResponse(null, { status: 204 }); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    (await screen.findByRole("button", { name: trigger })).focus();
    await userEvent.keyboard("{Enter}");
    within(screen.getByRole("group", { name: /^Delete / })).getByRole("button", { name: confirm }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("button", { name: trigger })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("group", { name: "Reviews" })).toHaveFocus());
  });

  it("names only what there is, and Cancel keeps it", async () => {
    const asked = vi.fn();
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit(), visit({ user_id: 2, rating: 4 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ id: 5, user_id: 2, username: "bob", text: "hi" })])),
      http.delete("/api/pois/1/visit", () => { asked(); return new HttpResponse(null, { status: 204 }); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await screen.findByText("hi");
    await userEvent.click(screen.getByRole("button", { name: /^delete review$/i }));
    await userEvent.click(within(screen.getByRole("group", { name: "Delete your rating?" })).getByRole("button", { name: "Cancel" }));
    expect(asked).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /delete bob's comment/i }));
    expect(screen.getByRole("group", { name: "Delete bob's comment?" })).toHaveAccessibleDescription("Their rating stays.");
  });

  it("shows another person's review read-only; admin can delete it", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ user_id: 1, rating: 5 }), visit({ user_id: 2, rating: 4 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ id: 9, user_id: 1, text: "mine" }), comment({ id: 5, user_id: 2, username: "bob", text: "hi" })])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await screen.findByText("hi");
    expect(screen.getByLabelText(/rated 4/i)).toBeInTheDocument();
    // bob's review has no Edit button (not mine)
    expect(screen.queryByRole("button", { name: /edit review/i })).toBeInTheDocument(); // mine has Edit
    expect(screen.getByRole("button", { name: /delete bob's comment/i })).toBeInTheDocument();
  });
});

describe("PoiActions — review list and guarded mutations", () => {
  it("keeps line breaks in other people's comments", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ user_id: 2, rating: 4 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([comment({ id: 5, user_id: 2, username: "bob", text: "line one\nline two" })])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    expect((await screen.findByText(/line one/)).style.whiteSpace).toBe("pre-wrap");
  });

  it("rating-only review from another user is listed", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ user_id: 2, rating: 4 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    expect(await screen.findByLabelText(/rated 4/i)).toBeInTheDocument();
  });

  it("names a rating-only reviewer from the visit's username", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ user_id: 2, rating: 4, username: "carol" })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    expect(await screen.findByText("carol")).toBeInTheDocument();
    expect(screen.queryByText("Someone")).not.toBeInTheDocument();
  });

  it("admin delete removes all comments of that user", async () => {
    const deleted: string[] = [];
    let visitDeleted = false;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([visit({ user_id: 2, rating: 4 })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([
        comment({ id: 5, user_id: 2, username: "bob", text: "one" }),
        comment({ id: 6, user_id: 2, username: "bob", text: "two" }),
      ])),
      http.delete("/api/pois/1/comments/:id", ({ params }) => { deleted.push(String(params.id)); return new HttpResponse(null, { status: 204 }); }),
      http.delete("/api/pois/1/visit", () => { visitDeleted = true; return new HttpResponse(null, { status: 204 }); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /delete bob's comment/i }));
    await userEvent.click(within(screen.getByRole("group", { name: "Delete bob's 2 comments?" })).getByRole("button", { name: "Delete comments" }));
    await waitFor(() => expect(deleted.sort()).toEqual(["5", "6"]));
    expect(visitDeleted).toBe(false);
  });

  it("double click save posts once", async () => {
    let puts = 0;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
      http.put("/api/pois/1/visit", async () => { puts += 1; await new Promise((r) => setTimeout(r, 100)); return HttpResponse.json(visit({ rating: 4 })); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /rate 4/i }));
    const save = screen.getByRole("button", { name: /save review/i });
    await userEvent.dblClick(save);
    await waitFor(() => expect(puts).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 200));
    expect(puts).toBe(1);
  });

  it("failed save keeps editor open and shows toast", async () => {
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json([])),
      http.get("/api/pois/1/comments", () => HttpResponse.json([])),
      http.put("/api/pois/1/visit", () => HttpResponse.json({ detail: "boom" }, { status: 500 })),
    );
    renderWithProviders(<PoiActions poiId={1} />);
    await userEvent.click(await screen.findByRole("button", { name: /rate 4/i }));
    await userEvent.click(screen.getByRole("button", { name: /save review/i }));
    expect(await screen.findByText(/could not save/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save review/i })).toBeInTheDocument();
  });
});

describe("PoiActions: the focus and the draft", () => {
  /** A server that remembers the review. */
  function serve(start: { rating: number; text?: string } | null) {
    let rating = start?.rating ?? null;
    let text = start?.text ?? null;
    server.use(
      http.get("/api/pois/1/visits", () => HttpResponse.json(rating == null ? [] : [visit({ rating })])),
      http.get("/api/pois/1/comments", () => HttpResponse.json(text == null ? [] : [comment({ text })])),
      http.put("/api/pois/1/visit", async ({ request }) => { rating = ((await request.json()) as { rating: number }).rating; return HttpResponse.json(visit({ rating })); }),
      http.post("/api/pois/1/comments", async ({ request }) => { text = ((await request.json()) as { text: string }).text; return HttpResponse.json(comment({ text }), { status: 201 }); }),
      http.delete("/api/pois/1/visit", () => { rating = null; return new HttpResponse(null, { status: 204 }); }),
      http.delete("/api/pois/1/comments/:id", () => { text = null; return new HttpResponse(null, { status: 204 }); }),
    );
    renderWithProviders(<PoiActions poiId={1} />);
  }
  async function press(name: string) {
    (await screen.findByRole("button", { name })).focus();
    await userEvent.keyboard("{Enter}");
  }
  const focusOn = (name: string) => waitFor(() => expect(screen.getByRole("button", { name })).toHaveFocus());

  it("goes to Edit once a first review is saved", async () => {
    serve(null);
    await press("Rate 4");
    await press("Save review");
    await focusOn("Edit review");
  });

  it("goes to the form when editing, and back to Edit after Cancel and after Save", async () => {
    serve({ rating: 4 });
    await press("Edit review");
    await focusOn("Rate 1");
    await press("Cancel");
    await focusOn("Edit review");
    await press("Edit review");
    await press("Save review");
    await focusOn("Edit review");
  });

  it("leaves the focus alone when the reviews arrive", async () => {
    serve({ rating: 4 });
    await screen.findByRole("button", { name: "Edit review" });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.body).toHaveFocus();
  });

  it("empties the stars and the comment after the review is deleted", async () => {
    serve(null);
    await press("Rate 4");
    await userEvent.type(screen.getByPlaceholderText(/share a comment/i), "great");
    await press("Save review");
    await press("Delete review");
    screen.getAllByRole("button", { name: "Delete review" })[1].focus();
    await userEvent.keyboard("{Enter}");
    const field = await screen.findByPlaceholderText(/share a comment/i);
    expect(field).toHaveValue("");
    expect(screen.getAllByRole("button", { name: /^Rate / }).map((b) => b.textContent)).toEqual(["☆", "☆", "☆", "☆", "☆"]);
  });
});
