import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import MapSection from "./MapSection";

const FULL = {
  google_api_key_set: false, nominatim_url: null,
  map_tile_url: "https://t.example/s.json", map_tile_attribution: null, default_map_center_lat: 52, default_map_center_lng: 4,
  default_map_zoom: 11, cookie_secure: false, routes_enabled: false, weather_enabled: false,
};

describe("MapSection", () => {
  it("saves nothing while a number is missing or out of range, and says which", async () => {
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.get("/api/settings", () => HttpResponse.json(FULL)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(FULL);
      }),
    );
    renderWithProviders(<MapSection />);
    const lat = await screen.findByLabelText(/default center lat/i);
    // The field is populated by an effect after the first paint; wait for the
    // value to land before clearing, else the clear can race the populate and
    // the stale value gets sent (flaky under parallel CI load).
    await waitFor(() => expect(lat).toHaveValue("52"));
    await userEvent.clear(lat);
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    expect(lat).toHaveAccessibleDescription("Enter a latitude, e.g. 52.3676");
    expect(lat).toHaveFocus();
    await userEvent.type(lat, "52,5");
    const zoom = screen.getByLabelText(/default zoom/i);
    await userEvent.clear(zoom);
    await userEvent.type(zoom, "23");
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    expect(lat).not.toBeInvalid();
    expect(zoom).toHaveAccessibleDescription("Zoom runs from 0 to 22");
    expect(patched).toBeNull();
    await userEvent.clear(zoom);
    await userEvent.type(zoom, "0");
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    await waitFor(() => expect(patched).toMatchObject({ default_map_center_lat: 52.5, default_map_zoom: 0 }));
  });

  it.each([
    ["saves the trimmed tile attribution", null, " © Example Maps ", "© Example Maps"],
    ["sends null when the tile attribution is cleared", "© Old", "", null],
  ])("%s", async (_name, stored, typed, expected) => {
    let patched: Record<string, unknown> | null = null;
    const current = { ...FULL, map_tile_attribution: stored };
    server.use(
      http.get("/api/settings", () => HttpResponse.json(current)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(current);
      }),
    );
    renderWithProviders(<MapSection />);
    await waitFor(() => expect(screen.getByLabelText(/tile style url/i)).toHaveValue(FULL.map_tile_url));
    const field = screen.getByLabelText(/attribution/i);
    expect(field).toHaveValue(stored ?? "");
    await userEvent.clear(field);
    if (typed) await userEvent.type(field, typed);
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toHaveProperty("map_tile_attribution", expected);
  });

  it("sends its own fields and no others", async () => {
    let patched: Record<string, unknown> = {};
    server.use(
      http.get("/api/settings", () => HttpResponse.json(FULL)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(FULL);
      }),
    );
    renderWithProviders(<MapSection />);
    await userEvent.click(await screen.findByRole("button", { name: /save map settings/i }));
    await waitFor(() => expect(Object.keys(patched).sort()).toEqual(["default_map_center_lat", "default_map_center_lng", "default_map_zoom", "map_tile_attribution", "map_tile_url"]));
  });
});
