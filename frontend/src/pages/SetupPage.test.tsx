// frontend/src/pages/SetupPage.test.tsx
// NOTE: shared MSW server lifecycle is managed globally by src/test/setup.ts —
// do NOT redeclare beforeAll/afterEach/afterAll here.
import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { server } from "../test/msw";
import { renderWithProviders } from "../test/utils";
import SetupPage from "./SetupPage";

describe("SetupPage", () => {
  it("renders the create-admin form with labeled fields", () => {
    renderWithProviders(<SetupPage />);
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create|set up|continue/i })).toBeInTheDocument();
  });

  const fill = async (name: string, pass: string) => {
    if (name) await userEvent.type(screen.getByLabelText("Username"), name);
    if (pass) await userEvent.type(screen.getByLabelText("Password"), pass);
    await userEvent.click(screen.getByRole("button"));
  };

  it("asks for a new password and says how long", () => {
    renderWithProviders(<SetupPage />);
    expect(screen.getByLabelText("Username")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("At least 8 characters");
  });

  it("stops a short password at its field, without a request", async () => {
    const asked = vi.fn();
    server.use(http.post("/api/auth/setup", () => { asked(); return HttpResponse.json({}); }));
    renderWithProviders(<SetupPage />);
    await fill("ada", "short");
    expect(screen.getByRole("alert")).toHaveTextContent("Use at least 8 characters");
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(asked).not.toHaveBeenCalled();
  });

  it("puts the server's answer about the password at the password", async () => {
    server.use(http.post("/api/auth/setup", () => HttpResponse.json(
      { detail: [{ loc: ["body", "password"], msg: "Value error, Password must be at most 72 bytes" }] }, { status: 422 })));
    renderWithProviders(<SetupPage />);
    await fill("ada", "long enough");
    expect(await screen.findByRole("alert")).toHaveTextContent("Password must be at most 72 bytes");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("is busy while the account is made", async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    server.use(http.post("/api/auth/setup", async () => { await held; return HttpResponse.json({ detail: "Setup already completed" }, { status: 409 }); }));
    renderWithProviders(<SetupPage />);
    await fill("ada", "long enough");
    expect(screen.getByRole("button")).toHaveTextContent("Creating account…");
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
    answer();
    expect(await screen.findByRole("alert")).toHaveTextContent("Setup already completed");
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-busy");
  });
});
