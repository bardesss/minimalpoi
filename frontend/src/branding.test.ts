import html from "../index.html?raw";
import favicon from "../public/favicon.svg?raw";
import manifestText from "../public/manifest.webmanifest?raw";
import { palette } from "./theme";

describe("browser and home-screen branding", () => {
  it("colours the browser chrome and splash from the tokens", () => {
    const manifest = JSON.parse(manifestText) as Record<string, string>;
    expect(html).toContain(`<meta name="theme-color" content="${palette.light.band}" />`);
    expect(manifest.theme_color).toBe(palette.light.band);
    expect(manifest.background_color).toBe(palette.light.page);
  });

  it("draws the favicon as a platform square on ink", () => {
    expect(favicon).not.toContain("Gradient");
    expect([...favicon.matchAll(/fill="(#[^"]+)"/g)].map(([, c]) => c)).toEqual([palette.light.band, palette.light.platform]);
  });
});
