// Regenerates .github/screenshots from a throwaway instance with demo data.
// See "Refreshing the screenshots" in the README.
import { execFileSync, execSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { DETAIL_PLACE, ROUTE } from "./data.mjs";
import { seed } from "./seed.mjs";

const root = resolve(import.meta.dirname, "../..");
const outDir = join(root, ".github", "screenshots");
const backend = join(root, "backend");

// mapArea is a piece of the page that shows bare map in every shot on that device.
const DESKTOP = { viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5, mapArea: { x: 1000, y: 250, width: 200, height: 200 } };
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, mapArea: { x: 95, y: 120, width: 200, height: 200 } };

const SHOTS = [
  { file: "map.webp", device: DESKTOP, path: () => "/", expect: DETAIL_PLACE },
  {
    file: "place.webp", device: DESKTOP, path: () => "/", expect: "Go hungry.",
    act: (page, ids) => page.locator(`[data-focus-id="poi:${ids.detailId}"]`).click(),
  },
  { file: "route.webp", device: DESKTOP, path: (ids) => `/routes/${ids.routeId}`, expect: ROUTE.nodes[2].poi },
  { file: "map-dark.webp", device: DESKTOP, scheme: "dark", path: () => "/", expect: DETAIL_PLACE },
  { file: "mobile.webp", device: MOBILE, path: () => "/", expect: DETAIL_PLACE },
];

function freePort() {
  return new Promise((ok, fail) => {
    const server = createServer().once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });
}

async function waitUntilUp(url, child) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Backend stopped with exit code ${child.exitCode}`);
    try {
      if ((await fetch(`${url}/api/auth/setup-status`)).ok) return;
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Backend did not start within 60 seconds");
}

/** Screenshots the page as WebP, about a quarter of the size of a PNG. The map
 * draws to a canvas and gives no "done" signal, so wait until the page has
 * looked the same for two seconds with the map drawn. */
async function settledScreenshot(page, mapArea) {
  let previous;
  let unchanged = 0;
  for (let i = 0; i < 60; i++) {
    const png = await page.screenshot();
    unchanged = previous?.equals(png) ? unchanged + 1 : 0;
    if (unchanged >= 4) {
      const { colours, webp } = await toWebp(page, png, mapArea);
      // A map that is not drawn yet is one flat colour.
      if (colours >= 20) return webp;
    }
    previous = png;
    await page.waitForTimeout(500);
  }
  throw new Error("The map was not drawn, or the page kept changing, for 30 seconds");
}

async function toWebp(page, png, { x, y, width, height }) {
  const { colours, webp } = await page.evaluate(async ({ data, area }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(...area.map((v) => v * devicePixelRatio)).data;
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.9 });
    return {
      colours: new Set(new Uint32Array(pixels.buffer)).size,
      webp: new Uint8Array(await blob.arrayBuffer()).toBase64(),
    };
  }, { data: png.toString("base64"), area: [x, y, width, height] });
  return { colours, webp: Buffer.from(webp, "base64") };
}

async function capture(browser, baseUrl, ids, shot) {
  const { mapArea, ...device } = shot.device;
  const context = await browser.newContext({ ...device, colorScheme: shot.scheme ?? "light", locale: "en-GB" });
  try {
    const [name, ...value] = ids.cookie.split("=");
    await context.addCookies([{ name, value: value.join("="), url: baseUrl }]);
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("requestfailed", (r) => {
      // Aborts are the app cancelling its own requests, e.g. tiles after a zoom.
      if (!r.failure()?.errorText.includes("ERR_ABORTED")) failures.push(`${r.url()}: ${r.failure()?.errorText}`);
    });
    page.on("response", (r) => { if (r.status() >= 400) failures.push(`${r.url()}: ${r.status()}`); });

    // Label fonts are requested once the map tiles have been parsed.
    const labels = page.waitForResponse((r) => /\/fonts?\/.+\.pbf/.test(r.url()));
    await Promise.all([labels, page.goto(baseUrl + shot.path(ids))]);
    await shot.act?.(page, ids);
    await page.getByText(shot.expect).first().waitFor();
    await page.locator("canvas.maplibregl-canvas").first().waitFor();
    await page.waitForLoadState("networkidle");
    const image = await settledScreenshot(page, mapArea);
    if (failures.length) throw new Error(`${shot.file}: ${failures.join("\n")}`);
    return image;
  } finally {
    await context.close();
  }
}

console.log("Building the frontend");
execSync("npm run build", { cwd: join(root, "frontend"), stdio: ["ignore", "ignore", "inherit"] });
const python = execFileSync(
  "uv", ["run", "--frozen", "python", "-c", "import sys; print(sys.executable)"],
  { cwd: backend, encoding: "utf8" },
).trim();

const dataDir = mkdtempSync(join(tmpdir(), "minimalpoi-screenshots-"));
const port = await freePort();
const baseUrl = `http://127.0.0.1:${port}`;
// DATABASE_URL would win over the temporary data dir and reach a real database.
const { DATABASE_URL: _ignored, ...env } = process.env;
const server = spawn(
  python, ["-m", "uvicorn", "app.main:app", "--port", String(port), "--log-level", "warning"],
  { cwd: backend, env: { ...env, MINIMALPOI_DATA_DIR: dataDir }, stdio: ["ignore", "inherit", "inherit"] },
);
const stopped = new Promise((r) => server.once("exit", r));
let browser;
try {
  await waitUntilUp(baseUrl, server);
  console.log("Adding demo data");
  const ids = await seed(baseUrl);
  // Without software rendering, a map that covers the whole page (the phone
  // layout) stays blank in screenshots.
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const images = await Promise.all(SHOTS.map((shot) => capture(browser, baseUrl, ids, shot)));
  // Written only once every shot worked, so a failure never leaves a mixed set.
  mkdirSync(outDir, { recursive: true });
  SHOTS.forEach((shot, i) => {
    writeFileSync(join(outDir, shot.file), images[i]);
    console.log(`${shot.file} (${Math.round(images[i].length / 1024)} kB)`);
  });
} finally {
  await browser?.close();
  server.kill();
  await stopped;
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
