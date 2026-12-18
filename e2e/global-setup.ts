import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { encodeEan13 } from "../src/features/import/ean13";
import { PRIDE } from "./mocks";

/** Chrome plays this file as its fake camera (--use-file-for-fake-video-capture). */
export const FAKE_CAMERA_VIDEO = join(tmpdir(), "fovea-e2e", "isbn-barcode.y4m");

const WIDTH = 640;
const HEIGHT = 480;
const MODULE_PX = 4;
const BAR_HEIGHT = 300;
const FRAMES = 10;

/** A Y4M video of a printed EAN-13 barcode: black bars centred on white paper. */
function writeBarcodeVideo(isbn13: string): void {
  const modules = encodeEan13(isbn13);
  const luma = new Uint8Array(WIDTH * HEIGHT).fill(235);
  const left = Math.round((WIDTH - modules.length * MODULE_PX) / 2);
  const top = Math.round((HEIGHT - BAR_HEIGHT) / 2);
  modules.forEach((isBar, module) => {
    if (!isBar) return;
    const x = left + module * MODULE_PX;
    for (let y = top; y < top + BAR_HEIGHT; y++) luma.fill(16, y * WIDTH + x, y * WIDTH + x + MODULE_PX);
  });
  const chroma = new Uint8Array((WIDTH / 2) * (HEIGHT / 2)).fill(128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), luma, chroma, chroma]);
  const header = Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F30:1 Ip A1:1 C420jpeg\n`);
  mkdirSync(dirname(FAKE_CAMERA_VIDEO), { recursive: true });
  writeFileSync(FAKE_CAMERA_VIDEO, Buffer.concat([header, ...Array.from({ length: FRAMES }, () => frame)]));
}

export default function globalSetup(): void {
  writeBarcodeVideo(PRIDE.isbn13);
}
