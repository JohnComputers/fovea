import type { BookMetadataInput } from "@/lib/db/books";
import type { Chapter } from "@/lib/types";

/** Progress of a long-running import step. fraction is 0..1, or null when unknown. */
export interface ImportProgress {
  stage: string;
  fraction: number | null;
}

export interface ImportOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ImportProgress) => void;
}

/** Where raw text came from; each source has different noise to clean. */
export type TextSource = "plain" | "gutenberg" | "ocr" | "pdf";

/** A parsed book. Text always comes from the user's file or a legal full-text source, never invented. */
export interface ParsedBook {
  metadata: Partial<BookMetadataInput>;
  chapters: Chapter[];
  cover?: Blob;
  /** Plain-language notes for the user about anything skipped or uncertain. */
  warnings: string[];
}

/** A book found by ISBN or title/author search. */
export interface BookSearchResult {
  /** Stable key for lists and de-duplication. */
  key: string;
  metadata: BookMetadataInput;
  sources: Array<"google" | "openlibrary">;
  /** Open Library work key such as "/works/OL45883W", used to look for full text. */
  openLibraryWorkKey?: string;
  /** A source reports a public-domain or full-view copy may exist. */
  mayHaveFullText: boolean;
}

export type FullTextProvider = "archive-gutenberg" | "archive-scan" | "gutenberg-link";

/** A legally accessible full-text copy: downloadable in the browser, or only linkable. */
export interface FullTextCandidate {
  id: string;
  provider: FullTextProvider;
  /** e.g. "Project Gutenberg e-text (via Internet Archive)". */
  label: string;
  /** Direct download URL, or the page to open when kind is "link". */
  url: string;
  /** "link": the browser cannot download it directly (no CORS); the user opens url and uploads the file. */
  kind: "download" | "link";
  /** "clean": proofread e-text. "ocr": machine-read scan that may contain errors. */
  quality: "clean" | "ocr";
  sizeBytes?: number;
}

/** Downloaded full text, ready for parseText(). */
export interface DownloadedText {
  text: string;
  source: TextSource;
  sourceUrl: string;
}
