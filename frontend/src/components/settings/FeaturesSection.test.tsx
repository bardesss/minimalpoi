import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw";
import { renderWithProviders } from "../../test/utils";
import FeaturesSection from "./FeaturesSection";
import MapSection from "./MapSection";

const FULL = {
  google_api_key_set: false, nominatim_url: null,
  map_tile_url: "https://t.example/s.json", map_tile_attribution: null, default_map_center_lat: 52, default_map_center_lng: 4,
  default_map_zoom: 11, cookie_secure: false, routes_enabled: false, weather_enabled: false,
};

describe("FeaturesSection", () => {
  it("leaves what is typed in the map settings alone, and sends only its own fields", async () => {
    let now: object = FULL;
    let patched: object | null = null;
    server.use(
      http.get("/api/settings", () => HttpResponse.json(now)),
      http.patch("/api/settings", async ({ request }) => {
        patched = (await request.json()) as object;
        now = { ...now, ...patched };
        return HttpResponse.json(now);
      }),
    );
    renderWithProviders(<><MapSection /><FeaturesSection /></>);
    const url = await screen.findByLabelText(/tile style url/i);
    await userEvent.clear(url);
    await userEvent.type(url, "https://mine.example");
    await userEvent.click(await screen.findByRole("checkbox", { name: /route planner/i }));
    await userEvent.click(screen.getByRole("button", { name: /save features/i }));
    expect(await screen.findByText("Features saved")).toBeInTheDocument();
    expect(patched).toEqual({ cookie_secure: false, routes_enabled: true, weather_enabled: false });
    expect(url).toHaveValue("https://mine.example");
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
    renderWithProviders(<FeaturesSection />);
    const toggle = await screen.findByRole("checkbox", { name: /route planner/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole("button", { name: /save features/i }));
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
    renderWithProviders(<FeaturesSection />);
    const toggle = await screen.findByRole("checkbox", { name: /weather on routes/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await userEvent.click(screen.getByRole("button", { name: /save features/i }));
    await waitFor(() => expect(patched).not.toBeNull());
    expect(patched).toHaveProperty("weather_enabled", true);
  });

  it("names the service, the rounding and the default in the weather help text", async () => {
    server.use(http.get("/api/settings", () => HttpResponse.json(FULL)));
    renderWithProviders(<FeaturesSection />);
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
    const save = () => screen.getByRole("button", { name: /save features/i });
    async function tickAndSave() {
      await userEvent.click(await screen.findByRole("checkbox", { name: /secure cookie/i }));
      await userEvent.click(save());
    }

    // jsdom serves the page over http://localhost, which is exactly the origin
    // where a Secure cookie would be discarded and lock the admin out.
    it("asks before turning it on over plain HTTP, and saves nothing until then", async () => {
      const patched = stubSettings();
      const browserConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      renderWithProviders(<FeaturesSection />);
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
      renderWithProviders(<FeaturesSection />);
      await tickAndSave();
      await callOff();
      expect(question()).not.toBeInTheDocument();
      expect(save()).toHaveFocus();
      expect(screen.getByRole("checkbox", { name: /secure cookie/i })).toBeChecked();
      expect(patched()).toBeNull();
    });

    it("saves once the warning is accepted", async () => {
      const patched = stubSettings();
      renderWithProviders(<FeaturesSection />);
      await tickAndSave();
      await userEvent.click(screen.getByRole("button", { name: "Turn on and save" }));
      await waitFor(() => expect(patched()).not.toBeNull());
      expect(patched()).toHaveProperty("cookie_secure", true);
      await waitFor(() => expect(question()).not.toBeInTheDocument());
      expect(save()).toHaveFocus();
    });

    it("drops the question when the box is unticked again", async () => {
      const patched = stubSettings();
      renderWithProviders(<FeaturesSection />);
      await tickAndSave();
      await userEvent.click(screen.getByRole("checkbox", { name: /secure cookie/i }));
      expect(question()).not.toBeInTheDocument();
      await userEvent.click(save());
      await waitFor(() => expect(patched()).toHaveProperty("cookie_secure", false));
    });

    it("stays out of the way when the setting is not being turned on", async () => {
      const patched = stubSettings();
      renderWithProviders(<FeaturesSection />);
      await userEvent.click(await screen.findByRole("checkbox", { name: /route planner/i }));
      await userEvent.click(save());
      await waitFor(() => expect(patched()).not.toBeNull());
      expect(question()).not.toBeInTheDocument();
    });
  });
});
