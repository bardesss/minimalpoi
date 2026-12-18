import html from "../index.html?raw";
import favicon from "../public/favicon.svg?raw";
import manifestText from "../public/manifest.webmanifest?raw";
import { theme } from "./theme";

describe("browser and home-screen branding", () => {
  it("colours the browser chrome and splash from the tokens", () => {
    const manifest = JSON.parse(manifestText) as Record<string, string>;
    expect(html).toContain(`<meta name="theme-color" content="${theme.color.ink}" />`);
    expect(manifest.theme_color).toBe(theme.color.ink);
    expect(manifest.background_color).toBe(theme.color.page);
  });

  it("draws the favicon as a platform square on ink", () => {
    expect(favicon).not.toContain("Gradient");
    expect([...favicon.matchAll(/fill="(#[^"]+)"/g)].map(([, c]) => c)).toEqual([theme.color.ink, theme.color.platform]);
  });
});
