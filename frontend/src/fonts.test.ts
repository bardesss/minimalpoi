import css from "./index.css?raw";

const files = Object.keys(import.meta.glob("./assets/fonts/*.woff2", { query: "?url" }));
const sources = import.meta.glob(["./**/*.{ts,tsx,css}", "!./**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => ({
  family: /font-family:\s*'([^']+)'/.exec(body)?.[1],
  weight: Number(/font-weight:\s*(\d+)/.exec(body)?.[1]),
  url: /url\('([^']+)'\)/.exec(body)?.[1] ?? "",
  range: /unicode-range:/.test(body),
}));

describe("bundled fonts", () => {
  it("serves every face from a file in the repo, never from a CDN", () => {
    expect(faces.length).toBeGreaterThan(0);
    for (const f of faces) expect(files, f.url).toContain(f.url);
    expect(css).not.toMatch(/url\(['"]?(https?:)?\/\//);
    expect(css).not.toContain("@import");
  });

  it("ships no font file that no face uses", () => {
    expect(files.filter((f) => !faces.some((face) => face.url === f))).toEqual([]);
  });

  it.each([["Barlow", [400, 500, 600, 700]], ["Barlow Semi Condensed", [600, 700]]])("declares %s in latin and latin-ext", (family, weights) => {
    for (const w of weights) {
      const match = faces.filter((f) => f.family === family && f.weight === w);
      expect(match.map((f) => /latin-ext/.test(f.url)).sort(), `${family} ${w}`).toEqual([false, true]);
      expect(match.every((f) => f.range)).toBe(true);
    }
  });

  it("no longer refers to Manrope", () => {
    expect(Object.keys(sources).filter((k) => sources[k].includes("Manrope"))).toEqual([]);
  });
});
