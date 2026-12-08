import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The default pdf.js build needs Promise.withResolvers (Safari 17.4+); on
// older Safari the contract editor and the signing page rendered no PDF at
// all. Browser code loads pdf.js only through lib/pdfjs-client.ts (legacy
// build with polyfills). v1.95.4, from HostHub 4f71c57a.

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

test("pdf.js is only loaded through the legacy build", () => {
  const offenders = ["app", "components", "lib"]
    .flatMap((dir) => walk(dir))
    .filter((file) => {
      const text = readFileSync(file, "utf8");
      if (file === join("lib", "pdfjs-client.ts")) return false;
      // Any import of pdf.js at all, default or legacy, bare or dynamic.
      return /["']pdfjs-dist(\/[^"']*)?["']/.test(text);
    });
  assert.deepEqual(offenders, []);
  assert.match(readFileSync("lib/pdfjs-client.ts", "utf8"), /pdfjs-dist\/legacy\/build\/pdf\.mjs/);
});
