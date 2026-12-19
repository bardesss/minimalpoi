import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import UsersSection from "./UsersSection";

const USERS = [
  { id: 1, username: "admin", role: "admin", preferred_team_id: null, disabled: false, created_at: "2026-06-25T00:00:00Z" },
  { id: 2, username: "bob", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-25T00:00:00Z" },
];

describe("UsersSection", () => {
  it("lists users and creates a new one", async () => {
    let created: unknown = null;
    server.use(
      http.get("/api/users", () => HttpResponse.json(USERS)),
      http.post("/api/users", async ({ request }) => {
        created = await request.json();
        return HttpResponse.json({ id: 3, username: "carol", role: "member", preferred_team_id: null, disabled: false, created_at: "2026-06-25T00:00:00Z" }, { status: 201 });
      }),
    );
    renderWithProviders(<UsersSection />);
    expect(await screen.findByText("bob")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /add user/i }));
    await userEvent.type(screen.getByLabelText(/^username$/i), "carol");
    await userEvent.type(screen.getByLabelText(/^password$/i), "password123");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(created).toMatchObject({ username: "carol", role: "member" }));
  });

  it("surfaces a create failure once, via a toast (no duplicate alert banner)", async () => {
    server.use(
      http.get("/api/users", () => HttpResponse.json(USERS)),
      http.post("/api/users", () => HttpResponse.json({ detail: "Username taken" }, { status: 400 })),
    );
    renderWithProviders(<UsersSection />);
    await screen.findByText("bob");
    await userEvent.click(screen.getByRole("button", { name: /add user/i }));
    await userEvent.type(screen.getByLabelText(/^username$/i), "carol");
    await userEvent.type(screen.getByLabelText(/^password$/i), "password123");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(await screen.findByText(/username taken/i)).toBeInTheDocument();
    // single channel: no role="alert" banner is rendered
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says what a new user still needs, without a request", async () => {
    const asked = vi.fn();
    server.use(
      http.get("/api/users", () => HttpResponse.json(USERS)),
      http.post("/api/users", () => { asked(); return HttpResponse.json({}); }),
      http.patch("/api/users/2", () => { asked(); return HttpResponse.json({}); }),
    );
    renderWithProviders(<UsersSection />);
    await screen.findByText("bob");
    await userEvent.click(screen.getByRole("button", { name: /add user/i }));
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("At least 8 characters");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(screen.getByLabelText("Username")).toHaveAccessibleDescription("Enter a username");
    expect(screen.getByLabelText("Username")).toHaveFocus();
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Use at least 8 characters");
    await userEvent.click(screen.getAllByRole("button", { name: /reset password/i })[1]);
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(screen.getByLabelText("New password for bob")).toHaveAccessibleDescription("Use at least 8 characters");
    expect(asked).not.toHaveBeenCalled();
  });
});
