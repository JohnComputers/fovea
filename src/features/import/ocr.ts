import { withBase } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { splitWords } from "@/lib/text";
import { splitIntoChapters } from "./chapters";
import { cleanText, isPageNumberLine, throwIfAborted } from "./clean";
import { mergePageParagraphs, removeRunningTextLines } from "./pdf-layout";
import { OCR_WARNING } from "./txt";
import type { ImportProgress, ParsedBook } from "./types";

const MAX_IMAGE_WIDTH = 2400;
const MIN_WORDS = 3;
const LOW_CONFIDENCE = 60;
const MAX_LISTED_PAGES = 8;

export interface OcrEngine {
  recognize(image: Blob | HTMLCanvasElement, signal?: AbortSignal): Promise<{ text: string; confidence: number }>;
  terminate(): Promise<void>;
}

const FAILED_MESSAGE =
  "Couldn't read any text from this image. Try again with better light, hold the camera steady and fill the frame with the page.";

type Source = Blob | HTMLCanvasElement;

function isDomCanvas(value: unknown): value is HTMLCanvasElement {
  return typeof HTMLCanvasElement !== "undefined" && value instanceof HTMLCanvasElement;
}

function canvasToBlob(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  if (isDomCanvas(canvas)) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob returned null"))), "image/png"),
    );
  }
  return canvas.convertToBlob({ type: "image/png" });
}

/** Shrinks very wide photos so a phone does not run out of memory during recognition. */
async function downscale(image: Source): Promise<Source> {
  if (isDomCanvas(image)) {
    if (image.width <= MAX_IMAGE_WIDTH) return image;
    const scale = MAX_IMAGE_WIDTH / image.width;
    const out = document.createElement("canvas");
    out.width = MAX_IMAGE_WIDTH;
    out.height = Math.round(image.height * scale);
    out.getContext("2d")?.drawImage(image, 0, 0, out.width, out.height);
    return out;
  }
  if (typeof createImageBitmap !== "function") return image;
  const bitmap = await createImageBitmap(image);
  try {
    if (bitmap.width <= MAX_IMAGE_WIDTH) return image;
    const width = MAX_IMAGE_WIDTH;
    const height = Math.round(bitmap.height * (MAX_IMAGE_WIDTH / bitmap.width));
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return image;
    context.drawImage(bitmap, 0, 0, width, height);
    return await canvasToBlob(canvas);
  } finally {
    bitmap.close();
  }
}

export async function createOcrEngine(onProgress?: (progress: ImportProgress) => void): Promise<OcrEngine> {
  const { createWorker } = await import("tesseract.js");
  let reading = false;
  let worker;
  onProgress?.({ stage: "Loading text recognition", fraction: null });
  try {
    worker = await createWorker("eng", 1, {
      workerPath: withBase("/vendor/tesseract/worker.min.js"),
      corePath: withBase("/vendor/tesseract/core"),
      langPath: withBase("/vendor/tesseract/lang"),
      logger: (message) => {
        if (!onProgress) return;
        if (reading && message.status === "recognizing text") {
          onProgress({ stage: "Reading page", fraction: message.progress });
        } else if (!reading) {
          onProgress({ stage: "Loading text recognition", fraction: message.progress });
        }
      },
    });
  } catch (error: unknown) {
    throw new AppError(
      "ocr-failed",
      `Text recognition couldn't start${error instanceof Error && error.message ? ` (${error.message})` : ""}. Check your connection, reload the page and try again.`,
    );
  }
  let terminated = false;
  const terminate = async (): Promise<void> => {
    if (terminated) return;
    terminated = true;
    await worker.terminate();
  };

  return {
    terminate,
    async recognize(image, signal) {
      throwIfAborted(signal);
      if (terminated) throw new AppError("aborted", "Text recognition was stopped.");
      let onAbort: (() => void) | undefined;
      const aborted = new Promise<never>((_resolve, reject) => {
        onAbort = () => {
          void terminate().catch(() => undefined);
          reject(new AppError("aborted", "Text recognition was stopped."));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      try {
        reading = true;
        onProgress?.({ stage: "Reading page", fraction: 0 });
        const prepared = await downscale(image);
        const result = await Promise.race([worker.recognize(prepared), aborted]);
        const text = result.data.text.trim();
        // Blank pages, covers and plates are normal in a book; callers fail only when no page has text.
        if (splitWords(text).length < MIN_WORDS) return { text: "", confidence: 0 };
        return { text, confidence: result.data.confidence };
      } catch (error: unknown) {
        if (error instanceof AppError) throw error;
        throw new AppError("ocr-failed", FAILED_MESSAGE);
      } finally {
        reading = false;
        if (onAbort) signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}

function listPages(pages: number[]): string {
  const shown = pages.slice(0, MAX_LISTED_PAGES).map(String);
  const extra = pages.length - shown.length;
  if (extra > 0) return `${shown.join(", ")} and ${extra} more`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

export function ocrPagesToBook(
  pages: Array<{ text: string; confidence: number }>,
  hints?: { title?: string; authors?: string[]; continuesBook?: boolean },
): ParsedBook {
  const withoutRunning = removeRunningTextLines(pages.map((p) => p.text));
  const pageParagraphs = withoutRunning.map((text) =>
    text
      .split("\n")
      .filter((line) => !isPageNumberLine(line))
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean),
  );
  const merged = mergePageParagraphs(pageParagraphs, false);
  const cleaned = cleanText(merged.join("\n\n"), "ocr");
  const title = hints?.title?.trim() || undefined;
  const warnings = [OCR_WARNING];
  const blank = pages.flatMap((page, index) => (page.text ? [] : [index + 1]));
  const hard = pages.flatMap((page, index) => (page.text && page.confidence < LOW_CONFIDENCE ? [index + 1] : []));
  if (hard.length === 1) warnings.push(`Page ${hard[0]} was hard to read; check it for errors.`);
  else if (hard.length > 1) warnings.push(`Pages ${listPages(hard)} were hard to read; check them for errors.`);
  if (blank.length === 1) warnings.push(`No text was found on page ${blank[0]}, so it was skipped. That's normal for a blank page or a picture.`);
  else if (blank.length > 1) warnings.push(`No text was found on pages ${listPages(blank)}, so they were skipped. That's normal for blank pages and pictures.`);

  const metadata: ParsedBook["metadata"] = { pageCount: pages.length };
  if (title) metadata.title = title;
  if (hints?.authors?.length) metadata.authors = hints.authors;
  return { metadata, chapters: splitIntoChapters(cleaned, { fallbackTitle: title, continuesBook: hints?.continuesBook }), warnings };
}
