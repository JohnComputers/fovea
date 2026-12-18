import type { PDFDocumentProxy } from "pdfjs-dist";
import { AppError } from "@/lib/errors";
import { normalizeForSearch, splitWords } from "@/lib/text";
import type { Chapter } from "@/lib/types";
import { splitIntoChapters } from "./chapters";
import { cleanText, readBlobBytes, throwIfAborted } from "./clean";
import {
  dominantLeftMargin,
  itemsToLines,
  linesToParagraphs,
  medianLineSpacing,
  mergePageParagraphs,
  removeRunningLines,
  type PdfLine,
  type PdfTextItem,
} from "./pdf-layout";
import { loadPdfjs, pdfDocumentParams } from "./pdfjs";
import type { ImportOptions, ParsedBook } from "./types";

const MEANINGFUL_PAGE_CHARS = 40;
const MIN_TEXT_PAGE_SHARE = 0.1;
const MIN_OPENING_WORDS = 150;
const RENDER_WIDTH_PX = 1800;
const MAX_RENDER_SCALE = 4;

const JUNK_METADATA = /^(untitled|unknown|none|null|document\d*|microsoft word\b.*|.*\.(docx?|pdf|indd|tex|rtf|txt|odt|qxd)|\s*)$/i;

function toAppPdfError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const name = error instanceof Error ? error.name : "";
  if (name === "PasswordException") {
    return new AppError("encrypted-pdf", "This PDF is password-protected. Remove the password in a PDF app, then add it again.");
  }
  if (name === "AbortException") return new AppError("aborted", "Import cancelled.");
  return new AppError("invalid-file", "This PDF looks damaged or isn't a real PDF file. Try opening it elsewhere, or re-download it.");
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

async function openPdf(file: Blob, signal?: AbortSignal): Promise<PDFDocumentProxy> {
  throwIfAborted(signal);
  const bytes = await readBlobBytes(file);
  if (!hasPdfHeader(bytes)) throw toAppPdfError(new Error("not a pdf"));
  const lib = await loadPdfjs();
  try {
    return await lib.getDocument(pdfDocumentParams(bytes)).promise;
  } catch (error: unknown) {
    throw toAppPdfError(error);
  }
}

async function readPageLines(doc: PDFDocumentProxy, pageNumber: number): Promise<PdfLine[]> {
  const page = await doc.getPage(pageNumber);
  try {
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      items.push({
        str: item.str,
        x: Number(item.transform[4]),
        y: Number(item.transform[5]),
        width: item.width,
        height: item.height || Math.abs(Number(item.transform[3])),
      });
    }
    return itemsToLines(items);
  } finally {
    page.cleanup();
  }
}

function usableMeta(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return JUNK_METADATA.test(trimmed) ? undefined : trimmed;
}

async function readMetadata(doc: PDFDocumentProxy): Promise<{ title?: string; authors?: string[]; }> {
  try {
    const info = (await doc.getMetadata()).info as Record<string, unknown>;
    const title = usableMeta(info.Title);
    const author = usableMeta(info.Author);
    const authors = author?.split(/\s*(?:;|&|\band\b)\s*/i).filter(Boolean);
    return { title, authors: authors?.length ? authors : undefined };
  } catch {
    return {};
  }
}

interface OutlineStart {
  title: string;
  pageIndex: number;
}

async function resolvePageIndex(doc: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | null> {
  try {
    const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
    if (!explicit || explicit.length === 0) return null;
    const target: unknown = explicit[0];
    if (typeof target === "number") return target;
    if (target && typeof target === "object") return await doc.getPageIndex(target as Parameters<PDFDocumentProxy["getPageIndex"]>[0]);
  } catch {
    return null;
  }
  return null;
}

type OutlineNode = { title: string; dest: string | unknown[] | null; items: OutlineNode[] };

async function readOutlineStarts(doc: PDFDocumentProxy): Promise<OutlineStart[]> {
  let outline: OutlineNode[] | null = null;
  try {
    outline = (await doc.getOutline()) as OutlineNode[] | null;
  } catch {
    return [];
  }
  if (!outline || outline.length === 0) return [];
  // Use top-level entries; go one level deeper when the top level is just a title or two.
  const nodes = outline.length < 3 ? outline.flatMap((n) => (n.items.length ? n.items : [n])) : outline;
  const starts: OutlineStart[] = [];
  for (const node of nodes) {
    const title = node.title.replace(/\s+/g, " ").trim();
    const pageIndex = await resolvePageIndex(doc, node.dest);
    if (title && pageIndex !== null) starts.push({ title, pageIndex });
  }
  starts.sort((a, b) => a.pageIndex - b.pageIndex);
  return starts.filter((s, i) => i === 0 || s.pageIndex !== starts[i - 1].pageIndex);
}

function paragraphsOf(pageParagraphs: readonly (readonly string[])[]): string[] {
  const merged = mergePageParagraphs(pageParagraphs, true);
  return cleanText(merged.join("\n\n"), "pdf").split("\n\n").filter(Boolean);
}

function chaptersFromOutline(starts: OutlineStart[], pageParagraphs: readonly (readonly string[])[]): Chapter[] | null {
  if (starts.length < 2) return null;
  const chapters: Chapter[] = [];
  const first = starts[0].pageIndex;
  if (first > 0) {
    const opening = paragraphsOf(pageParagraphs.slice(0, first));
    if (opening.reduce((n, p) => n + splitWords(p).length, 0) >= MIN_OPENING_WORDS) {
      chapters.push({ title: "Opening", paragraphs: opening });
    }
  }
  starts.forEach((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].pageIndex : pageParagraphs.length;
    let paragraphs = paragraphsOf(pageParagraphs.slice(start.pageIndex, end));
    if (paragraphs.length && normalizeForSearch(paragraphs[0]) === normalizeForSearch(start.title)) {
      paragraphs = paragraphs.slice(1);
    }
    if (paragraphs.length) chapters.push({ title: start.title, paragraphs });
  });
  return chapters.length >= 2 ? chapters : null;
}

export async function parsePdf(file: Blob, options?: ImportOptions): Promise<ParsedBook> {
  const { signal, onProgress } = options ?? {};
  const doc = await openPdf(file, signal);
  try {
    const pageCount = doc.numPages;
    if (pageCount === 0) throw new AppError("invalid-file", "This PDF has no pages.");

    const pages: PdfLine[][] = [];
    for (let n = 1; n <= pageCount; n++) {
      throwIfAborted(signal);
      onProgress?.({ stage: "Reading PDF pages", fraction: (n - 1) / pageCount });
      try {
        pages.push(await readPageLines(doc, n));
      } catch (error: unknown) {
        if (error instanceof Error && error.name === "AbortException") throw toAppPdfError(error);
        pages.push([]); // one unreadable page should not lose the whole book
      }
    }

    const textPages = pages.filter((lines) => lines.reduce((n, l) => n + l.text.length, 0) >= MEANINGFUL_PAGE_CHARS);
    if (textPages.length / pageCount < MIN_TEXT_PAGE_SHARE) {
      throw new AppError(
        "image-only-pdf",
        "This PDF is made of scanned images, so it has no text to read. You can run text recognition (OCR) on it instead.",
        { pageCount },
      );
    }

    onProgress?.({ stage: "Cleaning text", fraction: null });
    const withoutRunning = removeRunningLines(pages);
    const spacing = medianLineSpacing(withoutRunning);
    const margin = dominantLeftMargin(withoutRunning);
    const pageParagraphs = withoutRunning.map((lines) => linesToParagraphs(lines, spacing, margin));

    const meta = await readMetadata(doc);
    const outlineChapters = chaptersFromOutline(await readOutlineStarts(doc), pageParagraphs);
    const chapters =
      outlineChapters ??
      splitIntoChapters(cleanText(mergePageParagraphs(pageParagraphs, true).join("\n\n"), "pdf"), {
        fallbackTitle: meta.title,
      });

    const warnings: string[] = [];
    const blank = pageCount - textPages.length;
    if (blank > 0) {
      warnings.push(
        `${blank} of ${pageCount} pages had no text (probably scanned images or blank pages) and were skipped.`,
      );
    }
    onProgress?.({ stage: "Reading PDF pages", fraction: 1 });
    const metadata: ParsedBook["metadata"] = { pageCount };
    if (meta.title) metadata.title = meta.title;
    if (meta.authors) metadata.authors = meta.authors;
    return { metadata, chapters, warnings };
  } catch (error: unknown) {
    throw toAppPdfError(error);
  } finally {
    await doc.loadingTask.destroy();
  }
}

export interface RenderedPage {
  pageNumber: number;
  pageCount: number;
  image: Blob;
}

export async function renderPdfPages(
  file: Blob,
  options: ImportOptions & { onPage: (page: RenderedPage) => Promise<void> | void; maxPages?: number },
): Promise<void> {
  const { signal, onProgress, onPage, maxPages } = options;
  const doc = await openPdf(file, signal);
  try {
    const total = Math.min(doc.numPages, maxPages ?? doc.numPages);
    for (let n = 1; n <= total; n++) {
      throwIfAborted(signal);
      onProgress?.({ stage: "Preparing pages", fraction: (n - 1) / total });
      const page = await doc.getPage(n);
      try {
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(MAX_RENDER_SCALE, RENDER_WIDTH_PX / base.width);
        const viewport = page.getViewport({ scale });
        const image = await renderToPng(page, viewport);
        throwIfAborted(signal);
        await onPage({ pageNumber: n, pageCount: total, image });
      } finally {
        page.cleanup();
      }
    }
  } catch (error: unknown) {
    throw toAppPdfError(error);
  } finally {
    await doc.loadingTask.destroy();
  }
}

type PdfPage = Awaited<ReturnType<PDFDocumentProxy["getPage"]>>;

async function renderToPng(page: PdfPage, viewport: ReturnType<PdfPage["getViewport"]>): Promise<Blob> {
  const width = Math.ceil(viewport.width);
  const height = Math.ceil(viewport.height);
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new AppError("unknown", "This device couldn't prepare the page for reading.");
    // pdf.js types expect a DOM canvas; an OffscreenCanvas context works the same at runtime.
    await page.render({
      canvas: null,
      canvasContext: context as unknown as CanvasRenderingContext2D,
      viewport,
    }).promise;
    return canvas.convertToBlob({ type: "image/png" });
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    await page.render({ canvas, viewport }).promise;
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new AppError("unknown", "This device ran out of memory preparing a page."))),
        "image/png",
      );
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
