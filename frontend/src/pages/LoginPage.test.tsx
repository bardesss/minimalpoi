// NOTE: the shared MSW `server` lifecycle (listen/resetHandlers/close) is
// already managed globally by src/test/setup.ts — do NOT redeclare it here
// (doing so caused noisy/duplicate-listen output). This test relies on the
// default login handler in test/msw.ts (password !== "good" → 401).
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../test/msw";
import { renderWithProviders } from "../test/utils";
import LoginPage from "./LoginPage";

const username = () => screen.getByLabelText("Username");
const password = () => screen.getByLabelText("Password");
const button = () => screen.getByRole("button");

async function submit(name: string, pass: string) {
  if (name) await userEvent.type(username(), name);
  if (pass) await userEvent.type(password(), pass);
  await userEvent.click(button());
}

describe("LoginPage", () => {
  it("lets a password manager fill it in", () => {
    renderWithProviders(<LoginPage />);
    expect(username()).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
  });

  it("shows that it is busy, sends one request, and can be used again after an error", async () => {
    const asked = vi.fn();
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    server.use(http.post("/api/auth/login", async () => { asked(); await held; return HttpResponse.json({ detail: "Invalid credentials" }, { status: 401 }); }));
    renderWithProviders(<LoginPage />);
    await submit("admin", "wrong");
    expect(button()).toHaveTextContent("Logging in…");
    await userEvent.click(button());
    expect(button()).toHaveAttribute("aria-busy", "true");
    // Enter in a field does not go through the button.
    fireEvent.submit(screen.getByRole("form", { name: "Log in" }));
    answer();
    await screen.findByRole("alert");
    expect(asked).toHaveBeenCalledOnce();
    expect(button()).not.toHaveAttribute("aria-busy");
    expect(button()).toHaveTextContent("Log in");
  });

  it("says once that the pair is wrong, at both fields, and goes to the password", async () => {
    renderWithProviders(<LoginPage />);
    await submit("admin", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong username or password.");
    for (const field of [username(), password()]) {
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription("Wrong username or password.");
    }
    expect(password()).toHaveFocus();
    await userEvent.type(password(), "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(username()).not.toHaveAttribute("aria-invalid");
  });

  it("names the empty fields without asking the server", async () => {
    const asked = vi.fn();
    server.use(http.post("/api/auth/login", () => { asked(); return HttpResponse.json({}); }));
    renderWithProviders(<LoginPage />);
    await submit("", "");
    expect(username()).toHaveAccessibleDescription("Enter your username");
    expect(password()).toHaveAccessibleDescription("Enter your password");
    expect(username()).toHaveFocus();
    expect(asked).not.toHaveBeenCalled();
  });

  it.each([
    ["too many attempts", () => HttpResponse.json({ error: "Rate limit exceeded: 10 per 1 minute" }, { status: 429 }), "Too many attempts. Wait a while and try again."],
    ["no connection", () => HttpResponse.error(), "Couldn't reach the server. Check your connection and try again."],
  ])("keeps %s apart from the fields", async (_what, answer, message) => {
    server.use(http.post("/api/auth/login", answer));
    renderWithProviders(<LoginPage />);
    await submit("admin", "good");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(password()).not.toHaveAttribute("aria-invalid");
  });
});

describe("LoginPage when the session cookie is dropped", () => {
  it("explains the cookie was discarded instead of reporting a generic failure", async () => {
    // Credentials are accepted but the session can't be read back — the shape
    // of a Secure cookie on the plain-HTTP origin jsdom serves.
    server.use(
      http.get("/api/auth/me", () => HttpResponse.json({ detail: "Not authenticated" }, { status: 401 })),
    );
    renderWithProviders(<LoginPage />);
    await userEvent.type(screen.getByLabelText(/username/i), "admin");
    await userEvent.type(screen.getByLabelText(/password/i), "good");
    await userEvent.click(screen.getByRole("button", { name: /log in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/secure cookie/i);
  });
});
