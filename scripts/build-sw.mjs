// Runs after `next build`: lists every exported file in out/ and writes out/sw.js
// (precache list + content hash as version) from scripts/sw-template.js.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "out");
const basePath = (process.env.BASE_PATH ?? "").replace(/\/$/, "");

// vendor/ (OCR + PDF engines, ~30 MB) is cached on first use instead of at install.
const EXCLUDED = [/^vendor\//, /^sw\.js$/, /\.map$/, /^\.nojekyll$/];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// Next 16.5 on Windows writes route-segment files as __next.a/b.txt (it joins the segment path with "\"),
// but the client router fetches __next.a.b.txt, so every in-app link 404s. Flatten them; a no-op elsewhere.
const nestedSegmentDirs = new Set();
for (const full of walk(out)) {
  const parts = relative(out, full).split(sep);
  const at = parts.findIndex((part) => part.startsWith("__next."));
  if (at === -1 || at === parts.length - 1) continue;
  renameSync(full, join(out, ...parts.slice(0, at), parts.slice(at).join(".")));
  nestedSegmentDirs.add(join(out, ...parts.slice(0, at + 1)));
}
for (const dir of nestedSegmentDirs) rmSync(dir, { recursive: true });

const files = walk(out)
  .map((full) => ({ full, rel: relative(out, full).split(sep).join("/") }))
  .filter(({ rel }) => !EXCLUDED.some((pattern) => pattern.test(rel)))
  .sort((a, b) => a.rel.localeCompare(b.rel));

const hash = createHash("sha256");
const urls = files.map(({ full, rel }) => {
  hash.update(rel);
  hash.update(readFileSync(full));
  if (rel === "index.html") return `${basePath}/`;
  if (rel.endsWith("/index.html")) return `${basePath}/${rel.slice(0, -"index.html".length)}`;
  return `${basePath}/${rel}`;
});

const version = hash.digest("hex").slice(0, 12);
const template = readFileSync(join(root, "scripts", "sw-template.js"), "utf8");
const sw = template
  .replace("__BUILD_ID__", version)
  .replace("__BASE_PATH__", basePath)
  .replace("__PRECACHE_URLS__", JSON.stringify(urls, null, 2));

writeFileSync(join(out, "sw.js"), sw);
writeFileSync(join(out, ".nojekyll"), "");
console.log(`build-sw: wrote out/sw.js (version ${version}, ${urls.length} precached files)`);
