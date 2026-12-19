import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../api/client";
import ShareLinkModal from "./ShareLinkModal";
import type { RouteDetail, ShareInfo } from "../../types/api";
import { renderWithProviders } from "../../test/utils";

const putShareSpy = vi.fn<(routeId: number, body: unknown) => Promise<ShareInfo>>();
const regenerateShareSpy = vi.fn<(routeId: number) => Promise<ShareInfo>>();
const deleteShareSpy = vi.fn<(routeId: number) => Promise<void>>();
vi.mock("../../api/share", () => ({
  putShare: (...a: unknown[]) => putShareSpy(...(a as [number, unknown])),
  regenerateShare: (...a: unknown[]) => regenerateShareSpy(...(a as [number])),
  deleteShare: (...a: unknown[]) => deleteShareSpy(...(a as [number])),
}));

const baseRoute = {
  id: 1, name: "Trip", start_date: "2026-07-14", end_date: null, scheduled_end_date: "2026-07-16",
  node_count: 0, created_by: 1, owner_username: "admin", team_id: null, team_name: null, round_trip: false,
  can_edit: true, nodes: [], legs: [], attachments: [], total_distance_m: 0, total_duration_s: 0,
} as unknown as RouteDetail;

const activeShare: ShareInfo = {
  token: "tok123", url: "http://other-host/s/tok123", expires_at: null, password_set: false,
};

function routeWithShare(share: ShareInfo | null): RouteDetail {
  return { ...baseRoute, share } as RouteDetail;
}

beforeEach(() => {
  putShareSpy.mockReset();
  regenerateShareSpy.mockReset();
  deleteShareSpy.mockReset();
  putShareSpy.mockResolvedValue(activeShare);
  regenerateShareSpy.mockResolvedValue({ ...activeShare, token: "tok456" });
  deleteShareSpy.mockResolvedValue(undefined);
});

describe("ShareLinkModal", () => {
  it("offers to create a public link when none exists", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(null)} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /create public link/i }));
    await waitFor(() => expect(putShareSpy).toHaveBeenCalledWith(1, {}));
  });

  it("shows the public URL built from window.location.origin, not the raw share.url", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    const expected = `${window.location.origin}/s/tok123`;
    expect(await screen.findByDisplayValue(expected)).toBeInTheDocument();
  });

  it("sets a password and clears the field on success", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    const passwordInput = screen.getByLabelText(/password/i) as HTMLInputElement;
    fireEvent.change(passwordInput, { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /^set$/i }));
    await waitFor(() => expect(putShareSpy).toHaveBeenCalledWith(1, { password: "secret123" }));
    await waitFor(() => expect(passwordInput.value).toBe(""));
  });

  it("keeps the typed password when Set fails", async () => {
    putShareSpy.mockRejectedValueOnce(new Error("boom"));
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    const passwordInput = screen.getByLabelText(/password/i) as HTMLInputElement;
    fireEvent.change(passwordInput, { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /^set$/i }));
    await screen.findByRole("status");
    expect(passwordInput.value).toBe("secret123");
  });

  it("removes the password when Remove is clicked", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare({ ...activeShare, password_set: true })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /remove/i }));
    await waitFor(() => expect(putShareSpy).toHaveBeenCalledWith(1, { remove_password: true }));
  });

  it("sets an expiry preset", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /7 days/i }));
    await waitFor(() => expect(putShareSpy).toHaveBeenCalledWith(1, { expires_at: expect.any(String) }));
  });

  it("stops a password the server would refuse", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: /^(set|change)$/i }));
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Use at least 8 characters");
    expect(putShareSpy).not.toHaveBeenCalled();
  });

  it("shows the server's word on the password at the field", async () => {
    putShareSpy.mockRejectedValueOnce(new ApiError(422, "password: too long", { password: "Password is too long (max 72 bytes)" }));
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "é".repeat(40) } });
    fireEvent.click(screen.getByRole("button", { name: /^(set|change)$/i }));
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Password is too long (max 72 bytes)"));
  });

  it("revokes the link", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(screen.getByRole("group", { name: "Revoke the public link?" })).toHaveAccessibleDescription("Everyone who has it loses access at once.");
    expect(deleteShareSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Revoke link" }));
    await waitFor(() => expect(deleteShareSpy).toHaveBeenCalledWith(1));
  });

  it("puts the focus on the button that makes a new link after revoking", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "Revoke" }).focus();
    await userEvent.keyboard("{Enter}{Tab}{Enter}");
    expect(await screen.findByRole("button", { name: "Create public link" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Create public link" })).toHaveFocus());
  });

  it("puts the focus on Copy once the link is made", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(null)} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "Create public link" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Copy" })).toHaveFocus());
  });

  // Chrome takes the focus off a button that gets disabled while the server
  // answers; jsdom does not, so these do it themselves.
  const loseFocusOnAnswer = (answer: ShareInfo | Error) => putShareSpy.mockImplementation(async () => {
    await waitFor(() => expect(document.activeElement).toBeDisabled());
    // Nor does it blur a disabled button, so the focus leaves by way of something else.
    const other = document.body.appendChild(document.createElement("input"));
    other.focus();
    other.remove();
    if (answer instanceof Error) throw answer;
    return answer;
  });

  it("puts the focus in the password field after setting the password", async () => {
    loseFocusOnAnswer({ ...activeShare, password_set: true });
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Password"), "a-long-enough-test-value");
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Remove password" });
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());
  });

  it.each([["saved", { ...activeShare, expires_at: "2099-01-01T00:00:00Z" }], ["refused", new Error("no")]])("keeps the focus on the expiry that was chosen when it is %s", async (_, answer) => {
    loseFocusOnAnswer(answer);
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "7 days" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "7 days" })).toBeEnabled());
    await waitFor(() => expect(screen.getByRole("button", { name: "7 days" })).toHaveFocus());
  });

  it("puts the focus in the password field after removing the password", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare({ ...activeShare, password_set: true })} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "Remove password" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());
  });

  it("regenerates the link", async () => {
    renderWithProviders(<ShareLinkModal route={routeWithShare(activeShare)} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.getByRole("group", { name: "Make a new link?" })).toHaveAccessibleDescription("The current one stops working for everyone who has it.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(regenerateShareSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    fireEvent.click(screen.getByRole("button", { name: "Make new link" }));
    await waitFor(() => expect(regenerateShareSpy).toHaveBeenCalledWith(1));
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    renderWithProviders(<ShareLinkModal route={routeWithShare(null)} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
