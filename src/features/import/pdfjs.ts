import { AppError } from "@/lib/errors";
import { withBase } from "@/lib/env";

type PdfjsModule = typeof import("pdfjs-dist");

let cached: Promise<PdfjsModule> | null = null;

/** Loads the self-hosted pdf.js at runtime (copied to /vendor/pdfjs by scripts/copy-vendor.mjs), outside the bundle. */
export function loadPdfjs(): Promise<PdfjsModule> {
  if (!cached) {
    cached = (async (): Promise<PdfjsModule> => {
      const lib = (await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ withBase("/vendor/pdfjs/pdf.min.mjs")
      )) as PdfjsModule;
      lib.GlobalWorkerOptions.workerSrc = withBase("/vendor/pdfjs/pdf.worker.min.mjs");
      return lib;
    })().catch((error: unknown) => {
      cached = null; // allow a retry after a transient failure
      throw new AppError(
        "unknown",
        `The PDF reader couldn't be loaded${error instanceof Error ? ` (${error.message})` : ""}. Reload the page and try again.`,
      );
    });
  }
  return cached;
}

export function pdfDocumentParams(data: Uint8Array): {
  data: Uint8Array;
  cMapUrl: string;
  cMapPacked: boolean;
  standardFontDataUrl: string;
  wasmUrl: string;
  isEvalSupported: boolean;
} {
  return {
    data,
    cMapUrl: withBase("/vendor/pdfjs/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: withBase("/vendor/pdfjs/standard_fonts/"),
    wasmUrl: withBase("/vendor/pdfjs/wasm/"),
    isEvalSupported: false,
  };
}
