// Regenerates the screenshots used by the user guide (docs/guide/img) from the real app.
//
//   npm run guide:shots            (builds dist/, serves it, drives Chromium, writes PNGs)
//
// The app runs in demo mode (?demo=1: made-up data for "Anna Demo", nothing stored) with the
// clock pinned to a fixed day, so the images are stable between runs and only change when
// the app does. Needs Playwright, which is not a dependency of the app:
//   npm i --no-save playwright && npx playwright install chromium   (CI does this)
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const dist = join(root, "dist");
const out = join(root, "docs", "guide", "img");
// Wednesday 10:20, a normal working day for the demo schedule.
const NOW = new Date("2026-03-18T10:20:00+01:00");

if (!process.env.GUIDE_SKIP_BUILD) execSync("npm run build", { cwd: root, stdio: "inherit" });
mkdirSync(out, { recursive: true });

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  let file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || path.endsWith("/")) {
    file = join(dist, "index.html");
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// createRequire (not import) so a globally installed Playwright is found through NODE_PATH too.
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);

async function newPage(viewport, search = "?demo=1") {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    locale: "sv-SE",
    timezoneId: "Europe/Stockholm",
    colorScheme: "light",
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem("min-tid-theme", "light"));
  await page.goto(base + "/" + search);
  await page.waitForTimeout(600);
  return page;
}
const shot = async (page, name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(out, name + ".png") });
  console.log("  " + name);
};
const PHONE = { width: 390, height: 780 };
const tab = (page, label) =>
  page
    .locator("nav button:visible", { hasText: new RegExp(`^\\s*${label}\\s*$`) })
    .first()
    .click();
const text = (page, t) => page.getByText(t, { exact: true }).first();

// ── The app (demo data) ────────────────────────────────────────
{
  const page = await newPage(PHONE);
  await shot(page, "idag");
  await text(page, "Lägg till utlägg").click();
  await page.waitForTimeout(500);
  await shot(page, "utlagg");
  await page.reload();
  await page.waitForTimeout(600);

  await tab(page, "Kalender");
  await shot(page, "kalender");
  await page
    .getByRole("button", { name: /Välj dagar/ })
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, "kalender-valj");

  await tab(page, "Rapport");
  await shot(page, "rapport");

  await tab(page, "Mer");
  await shot(page, "mer");
  await text(page, "Hur du rapporterar").click();
  await shot(page, "rapportera");
  await page.keyboard.press("Escape");
  await page.reload();
  await page.waitForTimeout(600);
  await tab(page, "Mer");
  await text(page, "Restid")
    .click()
    .catch(() => {});
  await shot(page, "restid");
  await page.context().close();
}

// ── Desktop ────────────────────────────────────────────────────
{
  const page = await newPage({ width: 1280, height: 860 });
  await shot(page, "skrivbord");
  await page.context().close();
}

// ── Onboarding (a fresh visitor: no demo, nothing stored) ──────
{
  const page = await newPage(PHONE, "");
  await shot(page, "onb-valkommen");
  await text(page, "Ny användare").click();
  await page.waitForTimeout(300);
  await page.locator("input").first().fill("Anna");
  await shot(page, "onb-namn");
  await page
    .getByRole("button", { name: /Nästa|Fortsätt/ })
    .first()
    .click();
  await page.waitForTimeout(300);
  await shot(page, "onb-stil");
  await page
    .getByRole("button", { name: /Fortsätt|Nästa/ })
    .first()
    .click();
  await page.waitForTimeout(300);
  await shot(page, "onb-starttid");
  await page
    .getByRole("button", { name: /Fortsätt|Nästa/ })
    .first()
    .click();
  await page.waitForTimeout(300);
  await shot(page, "onb-val");
  await text(page, "Anpassa schema").click();
  await page.waitForTimeout(300);
  await shot(page, "onb-schema");
  await page
    .getByRole("group", { name: "Antal veckor" })
    .getByRole("button", { name: "2" })
    .click();
  await page.waitForTimeout(300);
  await shot(page, "onb-rotation");
  await page.context().close();
}

await browser.close();
server.close();
console.log("Done:", out);
