import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/schema";
import { normalizeForSearch, normalizeTitle } from "@/lib/text";
import type { Book, Progress } from "@/lib/types";

export interface LibraryEntry {
  book: Book;
  progress?: Progress;
}

export type ReadingState = "reading" | "not-started" | "completed";
export type Shelf = "all" | "favorites" | ReadingState | `collection:${string}`;
export type SortKey = "recent" | "added" | "title" | "author" | "progress";

export const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
  { value: "recent", label: "Recently opened" },
  { value: "added", label: "Recently added" },
  { value: "title", label: "Title" },
  { value: "author", label: "Author" },
  { value: "progress", label: "Progress" },
];

export function readingState({ progress }: LibraryEntry): ReadingState {
  if (progress?.completed) return "completed";
  if (progress && (progress.wordIndex > 0 || progress.totalReadingMs > 0)) return "reading";
  return "not-started";
}

/** Reading time left at the book's speed-reading speed, or null when there is no text. */
export function timeLeftMs({ book, progress }: LibraryEntry): number | null {
  if (!book.hasText || !progress || progress.wpm <= 0) return null;
  const units = progress.remainingUnits ?? Math.max(0, book.wordCount - progress.wordIndex);
  return (units * 60_000) / progress.wpm;
}

export function matchesShelf(entry: LibraryEntry, shelf: Shelf): boolean {
  if (shelf === "all") return true;
  if (shelf === "favorites") return entry.book.favorite;
  if (shelf.startsWith("collection:")) return entry.book.collections.includes(shelf.slice("collection:".length));
  return readingState(entry) === shelf;
}

export function matchesQuery({ book }: LibraryEntry, query: string): boolean {
  const terms = normalizeForSearch(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeForSearch([book.title, ...book.authors, ...book.collections].join(" "));
  return terms.every((term) => haystack.includes(term));
}

function surname(authors: readonly string[]): string {
  return normalizeForSearch(authors[0] ?? "").split(" ").pop() ?? "";
}

const byTitle = (a: LibraryEntry, b: LibraryEntry) => normalizeTitle(a.book.title).localeCompare(normalizeTitle(b.book.title));

function byAuthor(a: LibraryEntry, b: LibraryEntry): number {
  const first = surname(a.book.authors);
  const second = surname(b.book.authors);
  if (!first !== !second) return first ? -1 : 1; // books without an author go last
  return first.localeCompare(second) || byTitle(a, b);
}

const COMPARATORS: Record<SortKey, (a: LibraryEntry, b: LibraryEntry) => number> = {
  recent: (a, b) => (b.book.lastOpenedAt ?? 0) - (a.book.lastOpenedAt ?? 0) || b.book.addedAt - a.book.addedAt,
  added: (a, b) => b.book.addedAt - a.book.addedAt,
  title: byTitle,
  author: byAuthor,
  progress: (a, b) => (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0) || byTitle(a, b),
};

export function filterAndSort(entries: readonly LibraryEntry[], shelf: Shelf, query: string, sort: SortKey): LibraryEntry[] {
  return entries.filter((entry) => matchesShelf(entry, shelf) && matchesQuery(entry, query)).sort(COMPARATORS[sort]);
}

export function collectionNames(entries: readonly LibraryEntry[]): string[] {
  return Array.from(new Set(entries.flatMap((entry) => entry.book.collections))).sort((a, b) => a.localeCompare(b));
}

/** The book to offer on the home screen: the last one opened that isn't finished. */
export function pickCurrentBook(entries: readonly LibraryEntry[]): LibraryEntry | undefined {
  return entries
    .filter((entry) => entry.book.hasText && readingState(entry) !== "completed")
    .sort(COMPARATORS.recent)[0];
}

/** Every book with its progress; updates live when either changes. */
export function useLibraryEntries(): LibraryEntry[] | undefined {
  return useLiveQuery(async () => {
    const [books, progress] = await Promise.all([db.books.toArray(), db.progress.toArray()]);
    const byBook = new Map(progress.map((item) => [item.bookId, item]));
    return books.map((book) => ({ book, progress: byBook.get(book.id) }));
  }, []);
}
