// Copies the browser runtimes for OCR (tesseract.js) and PDF parsing (pdf.js) into
// public/vendor so the app never depends on a CDN and keeps working offline after first use.
// Runs before `next dev` and `next build` (see package.json).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const target = join(root, "public", "vendor");

/** [source inside node_modules, destination inside public/vendor] */
const copies = [
  ["tesseract.js/dist/worker.min.js", "tesseract/worker.min.js"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "tesseract/worker.min.js.LICENSE.txt"],
  ["tesseract.js/LICENSE.md", "tesseract/LICENSE.md"],
  ["tesseract.js-core/LICENSE", "tesseract/core/LICENSE"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "tesseract/lang/eng.traineddata.gz"],
  ["pdfjs-dist/legacy/build/pdf.min.mjs", "pdfjs/pdf.min.mjs"],
  ["pdfjs-dist/legacy/build/pdf.worker.min.mjs", "pdfjs/pdf.worker.min.mjs"],
  ["pdfjs-dist/cmaps", "pdfjs/cmaps"],
  ["pdfjs-dist/standard_fonts", "pdfjs/standard_fonts"],
  ["pdfjs-dist/wasm", "pdfjs/wasm"],
];

// tesseract.js picks the core build (SIMD / relaxed SIMD / plain) that the device supports.
for (const file of readdirSync(join(modules, "tesseract.js-core"))) {
  if (file.endsWith(".wasm.js")) copies.push([`tesseract.js-core/${file}`, `tesseract/core/${file}`]);
}

rmSync(target, { recursive: true, force: true });
for (const [from, to] of copies) {
  const source = join(modules, from);
  if (!existsSync(source)) {
    console.error(`copy-vendor: missing ${from}. Run "npm install" first.`);
    process.exit(1);
  }
  const destination = join(target, to);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true });
}
console.log(`copy-vendor: copied ${copies.length} OCR/PDF runtime assets to public/vendor`);
