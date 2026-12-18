// Shared data model. Every record carries an id/bookId and updatedAt so an optional
// cloud sync layer can be added later without reshaping local data.

export type BookSource = "sample" | "gutenberg" | "archive" | "epub" | "pdf" | "txt" | "ocr" | "manual";

export interface Chapter {
  title: string;
  /** Cleaned paragraphs; words inside a paragraph are separated by single spaces. */
  paragraphs: string[];
}

export interface Book {
  id: string;
  title: string;
  authors: string[];
  isbn13?: string;
  isbn10?: string;
  description?: string;
  pageCount?: number;
  /** As published by the metadata source: "1865", "2004-05" or "2004-05-01". */
  publishedDate?: string;
  publisher?: string;
  language?: string;
  subjects?: string[];
  /** Remote cover, used only when no cover image is stored on the device. */
  coverUrl?: string;
  source: BookSource;
  /** Human-readable origin, e.g. "Project Gutenberg #11 via Internet Archive" or "my-book.epub". */
  sourceDetail?: string;
  sourceUrl?: string;
  /** False for books added from a barcode/search whose full text is not on the device yet. */
  hasText: boolean;
  wordCount: number;
  chapterCount: number;
  /** Fingerprint of the cleaned text, used to spot duplicate imports. */
  contentHash?: string;
  favorite: boolean;
  collections: string[];
  addedAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
}

export interface BookContent {
  bookId: string;
  chapters: Chapter[];
  updatedAt: number;
}

export interface StoredCover {
  bookId: string;
  blob: Blob;
}

export interface Progress {
  bookId: string;
  /** Index of the word currently shown (or shown next when reading resumes). */
  wordIndex: number;
  chapterIndex: number;
  wpm: number;
  /** 0–100 */
  percent: number;
  totalReadingMs: number;
  /**
   * Reading time left in word-lengths (pauses included), as last worked out by the reader.
   * Times 60000 / wpm gives milliseconds. Missing until the book is first opened.
   */
  remainingUnits?: number;
  completed: boolean;
  completedAt?: number;
  startedAt?: number;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  wordIndex: number;
  chapterIndex: number;
  snippet: string;
  note?: string;
  createdAt: number;
}

export type ReadingMode = "rsvp" | "text";

export interface ReadingSession {
  id: string;
  bookId: string;
  mode: ReadingMode;
  /** Local calendar day "YYYY-MM-DD" the session started on. */
  day: string;
  startedAt: number;
  endedAt: number;
  /** Time actually spent reading (playing in speed mode, scrolling in text mode). */
  activeMs: number;
  wordsRead: number;
  startWord: number;
  endWord: number;
  /** Speed setting in speed-reading mode. */
  wpm?: number;
}

export interface SpeedTestRound {
  passageId: string;
  kind: "baseline" | "rsvp";
  wpm: number;
  correct: number;
  total: number;
  passed: boolean;
  /** Reading time of the passage (baseline round only). */
  durationMs?: number;
}

export interface SpeedTestResult {
  id: string;
  takenAt: number;
  recommendedWpm: number;
  maxTestedWpm: number;
  /** Share of correct answers across speed-reading rounds, 0–1. */
  accuracy: number;
  comfortableMin: number;
  comfortableMax: number;
  /** Normal reading speed measured in the optional baseline round. */
  baselineWpm?: number;
  rounds: SpeedTestRound[];
}
