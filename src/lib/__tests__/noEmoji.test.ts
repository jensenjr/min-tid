// The UI draws its icons with Tabler (src/components/icons.tsx). Emoji render differently
// on every platform and cannot take the accent colour, so none may come back into the source.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
// Pictographs, dingbats (✓ ✕ ✅ ⚠ …) and the misc-technical clocks (⏰ ⏱ ⏳).
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{23F0}-\u{23FA}\u{2139}]/u;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("no emoji in the source", () => {
  it("uses icons instead of emoji", () => {
    const hits: string[] = [];
    for (const file of sourceFiles(ROOT)) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (EMOJI.test(line))
            hits.push(`${file.slice(ROOT.length + 1)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
