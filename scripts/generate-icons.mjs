// Renders the Fovea mark into the PNG icons the app needs (PWA, Apple touch icon, favicon).
// Run after changing the logo: node scripts/generate-icons.mjs
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Keep in sync with src/components/Logo.tsx.
function logoSvg({ rounded, scale }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rounded ? 116 : 0}" fill="#141518"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <rect x="242" y="86" width="28" height="96" rx="14" fill="#f4f1ea"/>
    <rect x="242" y="330" width="28" height="96" rx="14" fill="#f4f1ea"/>
    <circle cx="256" cy="256" r="76" fill="#ff5a3c"/>
  </g>
</svg>`;
}

const outputs = [
  { file: "public/icons/icon-192.png", size: 192, rounded: true, scale: 1 },
  { file: "public/icons/icon-512.png", size: 512, rounded: true, scale: 1 },
  // Maskable icons are cropped to a circle by Android: keep the mark inside the safe zone.
  { file: "public/icons/maskable-512.png", size: 512, rounded: false, scale: 0.8 },
  // iOS rounds the corners itself.
  { file: "src/app/apple-icon.png", size: 180, rounded: false, scale: 0.86 },
  { file: "src/app/icon.png", size: 96, rounded: true, scale: 1.08 },
];

for (const { file, size, rounded, scale } of outputs) {
  const target = join(root, file);
  mkdirSync(dirname(target), { recursive: true });
  await sharp(Buffer.from(logoSvg({ rounded, scale })))
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(target);
}
