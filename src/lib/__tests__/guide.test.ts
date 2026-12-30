import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The user guide (docs/guide) is part of every user-visible change: this test is the nudge.
const root = join(__dirname, "..", "..", "..");
const html = readFileSync(join(root, "docs", "guide", "index.html"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

describe("user guide", () => {
  it("was reviewed for the current version", () => {
    const m = html.match(/<meta name="guide-reviewed" content="([^"]+)"/);
    expect(m?.[1], "update docs/guide/index.html and its guide-reviewed meta").toBe(pkg.version);
  });

  it("only references screenshots that exist (npm run guide:shots)", () => {
    const imgs = [...html.matchAll(/src="(img\/[^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(existsSync(join(root, "docs", "guide", img)), img).toBe(true);
    }
  });

  it("has unique section ids and a working table of contents", () => {
    const ids = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const href of [...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1])) {
      expect(ids, href).toContain(href);
    }
  });

  it("keeps the product name and version as placeholders", () => {
    expect(html).toContain("__APP_NAME__");
    expect(html).toContain("__APP_VERSION__");
  });
});
