import { AppError } from "@/lib/errors";
import { splitWords } from "@/lib/text";
import { splitIntoChapters } from "./chapters";
import { cleanText, decodeText, readBlobBytes, stripGutenbergBoilerplate, throwIfAborted } from "./clean";
import type { ImportOptions, ParsedBook, TextSource } from "./types";

export const OCR_WARNING = "This text was machine-read from a scan and may contain errors. Check anything that looks odd.";

export function parseText(
  text: string,
  source: TextSource,
  hints?: { title?: string; authors?: string[] },
): ParsedBook {
  const stripped = stripGutenbergBoilerplate(text);
  const cleaned = cleanText(stripped.text, source === "plain" && stripped.text !== text ? "gutenberg" : source);
  const title = hints?.title?.trim() || stripped.title;
  const authors = hints?.authors?.length ? hints.authors : stripped.author ? [stripped.author] : undefined;
  const chapters = splitIntoChapters(cleaned, { fallbackTitle: title });
  const metadata: ParsedBook["metadata"] = {};
  if (title) metadata.title = title;
  if (authors) metadata.authors = authors;
  if (stripped.language) metadata.language = stripped.language;
  return { metadata, chapters, warnings: source === "ocr" ? [OCR_WARNING] : [] };
}

export async function parseTxt(file: Blob, options?: ImportOptions): Promise<ParsedBook> {
  throwIfAborted(options?.signal);
  options?.onProgress?.({ stage: "Reading text file", fraction: null });
  const text = decodeText(await readBlobBytes(file));
  throwIfAborted(options?.signal);
  const book = parseText(text, "plain");
  const hasWords = book.chapters.some((chapter) => chapter.paragraphs.some((p) => splitWords(p).length > 0));
  if (!hasWords) {
    throw new AppError("no-text", "No readable text was found in this file. Check that it is a plain text (.txt) book.");
  }
  return book;
}
