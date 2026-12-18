import type { Chapter } from "@/lib/types";
import { splitWords } from "@/lib/text";

export const FLAG_PARAGRAPH_END = 1;
export const FLAG_CHAPTER_END = 2;

export interface TokenizedBook {
  words: string[];
  /** Per-word bit flags (FLAG_*). */
  flags: Uint8Array;
  /** First word index of each chapter. An empty chapter starts where the next one does. */
  chapterStarts: number[];
  chapterTitles: string[];
  /** First word index of every paragraph, in reading order. */
  paragraphStarts: number[];
  /** Chapter index of every paragraph. */
  paragraphChapters: number[];
}

export function tokenizeChapters(chapters: readonly Chapter[]): TokenizedBook {
  const words: string[] = [];
  const flags: number[] = [];
  const chapterStarts: number[] = [];
  const chapterTitles: string[] = [];
  const paragraphStarts: number[] = [];
  const paragraphChapters: number[] = [];

  chapters.forEach((chapter, chapterIndex) => {
    const start = words.length;
    chapterStarts.push(start);
    chapterTitles.push(chapter.title);
    for (const paragraph of chapter.paragraphs) {
      const paragraphWords = splitWords(paragraph);
      if (paragraphWords.length === 0) continue;
      paragraphStarts.push(words.length);
      paragraphChapters.push(chapterIndex);
      for (const word of paragraphWords) {
        words.push(word);
        flags.push(0);
      }
      flags[flags.length - 1] |= FLAG_PARAGRAPH_END;
    }
    if (words.length > start) flags[flags.length - 1] |= FLAG_CHAPTER_END;
  });

  return { words, flags: Uint8Array.from(flags), chapterStarts, chapterTitles, paragraphStarts, paragraphChapters };
}

/** Index of the last entry in a sorted array that is <= value (0 if none). */
export function lastIndexAtOrBefore(sorted: readonly number[], value: number): number {
  let low = 0;
  let high = sorted.length - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (sorted[mid] <= value) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

export function chapterAt(book: TokenizedBook, wordIndex: number): number {
  return book.chapterStarts.length ? lastIndexAtOrBefore(book.chapterStarts, wordIndex) : 0;
}

export function paragraphAt(book: TokenizedBook, wordIndex: number): number {
  return book.paragraphStarts.length ? lastIndexAtOrBefore(book.paragraphStarts, wordIndex) : 0;
}

/** Word index range [start, end) of a chapter. */
export function chapterRange(book: TokenizedBook, chapterIndex: number): [number, number] {
  const start = book.chapterStarts[chapterIndex] ?? 0;
  const end = book.chapterStarts[chapterIndex + 1] ?? book.words.length;
  return [start, end];
}

/** A short excerpt around a word, for bookmarks and search results. */
export function snippetAt(book: TokenizedBook, wordIndex: number, before = 4, after = 10): string {
  const start = Math.max(0, wordIndex - before);
  const end = Math.min(book.words.length, wordIndex + after);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < book.words.length ? "…" : "";
  return `${prefix}${book.words.slice(start, end).join(" ")}${suffix}`;
}
