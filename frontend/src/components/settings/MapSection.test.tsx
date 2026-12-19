import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("saves the Route planner toggle", async () => {
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.get("/api/settings", () => HttpResponse.json(FULL)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...FULL, routes_enabled: true });
      }),
    );
    renderWithProviders(<MapSection />);
    const toggle = await screen.findByRole("checkbox", { name: /route planner/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toHaveProperty("routes_enabled", true);
  });

  it("saves the weather toggle", async () => {
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.get("/api/settings", () => HttpResponse.json(FULL)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...FULL, weather_enabled: true });
      }),
    );
    renderWithProviders(<MapSection />);
    const toggle = await screen.findByRole("checkbox", { name: /weather on routes/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole("button", { name: /save map settings/i }));
    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toHaveProperty("weather_enabled", true);
  });

  it("names the service, the rounding and the default in the weather help text", async () => {
    server.use(http.get("/api/settings", () => HttpResponse.json(FULL)));
    renderWithProviders(<MapSection />);
    await screen.findByRole("checkbox", { name: /weather on routes/i });
    expect(screen.getByText(/open-meteo\.com/i)).toBeInTheDocument();
    // The whole paragraph, so the rounding and the default read as one claim.
    const help = screen.getByText(/2 decimal places/i);
    expect(help).toHaveTextContent(/off by default/i);
    expect(help).toHaveTextContent(/about\s+1 km/i);
    expect(help).toHaveTextContent(/trip\s+dates/i);
    // What actually leaves the server: one point per day, not every stay.
    expect(help).toHaveTextContent(/first stop/i);
    expect(help).toHaveTextContent(/server \(never your browser\)/i);
  });

  describe("enabling secure cookies", () => {
    afterEach(() => vi.restoreAllMocks());

    function stubSettings() {
      let patched: Record<string, unknown> | null = null;
      server.use(
        http.get("/api/settings", () => HttpResponse.json(FULL)),
        http.patch("/api/settings", async ({ request }) => {
          patched = (await request.json()) as Record<string, unknown>;
          return HttpResponse.json({ ...FULL, cookie_secure: true });
        }),
      );
      return () => patched;
    }

    const question = () => screen.queryByRole("group", { name: "Turn on secure cookies?" });
    const save = () => screen.getByRole("button", { name: /save map settings/i });
    async function tickAndSave() {
      await userEvent.click(await screen.findByRole("checkbox", { name: /secure cookie/i }));
      await userEvent.click(save());
    }

    // jsdom serves the page over http://localhost, which is exactly the origin
    // where a Secure cookie would be discarded and lock the admin out.
    it("asks before turning it on over plain HTTP, and saves nothing until then", async () => {
      const patched = stubSettings();
      const browserConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      renderWithProviders(<MapSection />);
      await tickAndSave();
      expect(question()).toHaveAccessibleDescription(/https/i);
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      expect(browserConfirm).not.toHaveBeenCalled();
      expect(patched()).toBeNull();
    });

    it.each([
      ["Cancel", () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))],
      ["Escape", () => userEvent.keyboard("{Escape}")],
    ])("saves nothing on %s, and keeps what was filled in", async (_way, callOff) => {
      const patched = stubSettings();
      renderWithProviders(<MapSection />);
      await tickAndSave();
      await callOff();
      expect(question()).not.toBeInTheDocument();
      expect(save()).toHaveFocus();
      expect(screen.getByRole("checkbox", { name: /secure cookie/i })).toBeChecked();
      expect(patched()).toBeNull();
    });

    it("saves once the warning is accepted", async () => {
      const patched = stubSettings();
      renderWithProviders(<MapSection />);
      await tickAndSave();
      await userEvent.click(screen.getByRole("button", { name: "Turn on and save" }));
      await waitFor(() => expect(patched()).not.toBeNull());
      expect(patched()).toHaveProperty("cookie_secure", true);
      await waitFor(() => expect(question()).not.toBeInTheDocument());
      expect(save()).toHaveFocus();
    });

    it("still checks the numbers after the warning is accepted", async () => {
      const patched = stubSettings();
      renderWithProviders(<MapSection />);
      await tickAndSave();
      const zoom = screen.getByLabelText(/default zoom/i);
      await userEvent.clear(zoom);
      await userEvent.click(screen.getByRole("button", { name: "Turn on and save" }));
      expect(question()).not.toBeInTheDocument();
      expect(zoom).toHaveFocus();
      expect(patched()).toBeNull();
    });

    it("drops the question when the box is unticked again", async () => {
      const patched = stubSettings();
      renderWithProviders(<MapSection />);
      await tickAndSave();
      await userEvent.click(screen.getByRole("checkbox", { name: /secure cookie/i }));
      expect(question()).not.toBeInTheDocument();
      await userEvent.click(save());
      await waitFor(() => expect(patched()).toHaveProperty("cookie_secure", false));
    });

    it("stays out of the way when the setting is not being turned on", async () => {
      const patched = stubSettings();
      renderWithProviders(<MapSection />);
      await userEvent.click(await screen.findByRole("checkbox", { name: /route planner/i }));
      await userEvent.click(save());
      await waitFor(() => expect(patched()).not.toBeNull());
      expect(question()).not.toBeInTheDocument();
    });
  });
});
