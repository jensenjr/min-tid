// Builds the user guide site into _site/: docs/guide/index.html with the product name and
// version filled in, plus the screenshots. This folder is what GitHub Pages publishes.
//   npm run guide:build
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const src = join(root, "docs", "guide");
const out = join(root, "_site");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const name = process.env.VITE_APP_NAME || "min-tid";

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, "img"), join(out, "img"), { recursive: true });
const html = readFileSync(join(src, "index.html"), "utf8")
  .replaceAll("__APP_VERSION__", version)
  .replaceAll("__APP_NAME__", name);
writeFileSync(join(out, "index.html"), html);
writeFileSync(join(out, ".nojekyll"), "");
console.log(`Guide for ${name} ${version} → ${out}`);
