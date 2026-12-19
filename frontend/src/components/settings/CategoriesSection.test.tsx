import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import CategoriesSection from "./CategoriesSection";
import { DEFAULT_CATEGORY_COLOR } from "../../theme";

describe("CategoriesSection", () => {
  it("lists categories and creates a new one", async () => {
    let created: unknown = null;
    server.use(
      http.post("/api/categories", async ({ request }) => {
        created = await request.json();
        return HttpResponse.json({ id: 9, name: "Bars", color: "#4f46e5", icon: "beer", created_by: 1 }, { status: 201 });
      }),
    );
    renderWithProviders(<CategoriesSection />);
    expect(await screen.findByText("Restaurants")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /add category/i }));
    await userEvent.type(screen.getByLabelText(/category name/i), "Bars");
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(created).toMatchObject({ name: "Bars", color: DEFAULT_CATEGORY_COLOR }));
  });

  it("asks for a name instead of ignoring Save", async () => {
    renderWithProviders(<CategoriesSection />);
    await userEvent.click(await screen.findByRole("button", { name: /add category/i }));
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(screen.getByLabelText(/category name/i)).toHaveAccessibleDescription("Give the category a name");
    expect(screen.getByLabelText(/category name/i)).toHaveFocus();
  });

  it("drops the old error when another category is opened", async () => {
    renderWithProviders(<CategoriesSection />);
    await userEvent.click(await screen.findByRole("button", { name: /add category/i }));
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await userEvent.click(screen.getAllByRole("button", { name: /^edit$/i })[0]);
    expect(screen.getByLabelText(/category name/i)).not.toBeInvalid();
  });
});
