import { AppError } from "@/lib/errors";
import { countWords } from "@/lib/text";
import { readBlobBytes, throwIfAborted } from "./clean";
import { parseEpub } from "./epub";
import { parsePdf } from "./pdf";
import { parseTxt } from "./txt";
import type { ImportOptions, ParsedBook } from "./types";

const MAX_BYTES = 200 * 1024 * 1024;
const SNIFF_BYTES = 4096;
const UNSUPPORTED_MESSAGE =
  "This file type isn't supported. Use PDF, EPUB or TXT. Kindle files (.mobi, .azw) need converting first, for example with the free Calibre app.";
const TEXT_EXTENSIONS = new Set(["txt", "text", "md", "markdown"]);

type Kind = "txt" | "epub" | "pdf";

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

function startsWith(bytes: Uint8Array, text: string, offset = 0): boolean {
  return [...text].every((ch, i) => bytes[offset + i] === ch.charCodeAt(0));
}

function detectKind(file: File, head: Uint8Array): Kind {
  const ext = extensionOf(file.name);
  const mime = file.type.toLowerCase();
  if (startsWith(head, "%PDF-")) return "pdf";
  if (startsWith(head, "PK\u0003\u0004")) {
    // A zip: EPUB unless it is clearly another zip-based format (docx, odt, ...).
    if (ext === "epub" || mime === "application/epub+zip" || !ext || ext === "txt" || ext === "zip") return "epub";
    throw new AppError("unsupported-file", UNSUPPORTED_MESSAGE);
  }
  if (startsWith(head, "BOOKMOBI", 60) || startsWith(head, "TPZ", 0)) throw new AppError("unsupported-file", UNSUPPORTED_MESSAGE);
  if (ext === "pdf" || ext === "epub") return ext; // the parser reports a damaged file clearly
  const utf16Bom = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff);
  const looksBinary = !utf16Bom && head.subarray(0, SNIFF_BYTES).includes(0);
  if (!looksBinary && (TEXT_EXTENSIONS.has(ext) || mime.startsWith("text/plain") || (!ext && !mime))) return "txt";
  throw new AppError("unsupported-file", UNSUPPORTED_MESSAGE);
}

function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

export async function importFile(file: File, options?: ImportOptions): Promise<ParsedBook> {
  throwIfAborted(options?.signal);
  if (file.size === 0) {
    throw new AppError("invalid-file", "This file is empty. Choose a different file.");
  }
  if (file.size > MAX_BYTES) {
    throw new AppError("invalid-file", "This file is larger than 200 MB, which is too big to import. Try a smaller copy of the book.");
  }
  const head = (await readBlobBytes(file.slice(0, SNIFF_BYTES)));
  const kind = detectKind(file, head);
  const parsed = kind === "pdf" ? await parsePdf(file, options) : kind === "epub" ? await parseEpub(file, options) : await parseTxt(file, options);

  if (countWords(parsed.chapters) === 0) {
    throw new AppError("no-text", "No readable text was found in this file.");
  }
  const title = parsed.metadata.title?.trim() || titleFromFileName(file.name);
  return {
    ...parsed,
    metadata: {
      ...parsed.metadata,
      ...(title ? { title } : {}),
      source: kind,
      sourceDetail: file.name,
    },
  };
}
