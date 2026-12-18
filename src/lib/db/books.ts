import type { Book, BookContent, Chapter, Progress } from "@/lib/types";
import { contentHash, countWords, newId, normalizeForSearch, normalizeTitle } from "@/lib/text";
import { db } from "./schema";
import { guardStorage } from "./storage";

export type BookMetadataInput = Omit<
  Book,
  "id" | "addedAt" | "updatedAt" | "hasText" | "wordCount" | "chapterCount" | "contentHash" | "favorite" | "collections"
> & { favorite?: boolean; collections?: string[] };

export interface CreateBookInput {
  metadata: BookMetadataInput;
  /** Omit for a metadata-only book (text to be uploaded or scanned later). */
  chapters?: Chapter[];
  cover?: Blob;
  initialWpm: number;
}

function textStats(chapters: readonly Chapter[] | undefined) {
  if (!chapters || chapters.length === 0) return { hasText: false, wordCount: 0, chapterCount: 0, contentHash: undefined };
  const wordCount = countWords(chapters);
  return {
    hasText: wordCount > 0,
    wordCount,
    chapterCount: chapters.length,
    contentHash: wordCount > 0 ? contentHash(chapters) : undefined,
  };
}

function freshProgress(bookId: string, wpm: number, now: number): Progress {
  return { bookId, wordIndex: 0, chapterIndex: 0, wpm, percent: 0, totalReadingMs: 0, completed: false, updatedAt: now };
}

export async function createBook(input: CreateBookInput): Promise<string> {
  const id = newId();
  const now = Date.now();
  const book: Book = {
    ...input.metadata,
    id,
    favorite: input.metadata.favorite ?? false,
    collections: input.metadata.collections ?? [],
    ...textStats(input.chapters),
    addedAt: now,
    updatedAt: now,
  };
  await guardStorage(() =>
    db.transaction("rw", [db.books, db.contents, db.covers, db.progress], async () => {
      await db.books.add(book);
      if (input.chapters && book.hasText) await db.contents.put({ bookId: id, chapters: input.chapters, updatedAt: now });
      if (input.cover) await db.covers.put({ bookId: id, blob: input.cover });
      await db.progress.put(freshProgress(id, input.initialWpm, now));
    }),
  );
  return id;
}

export async function updateBook(id: string, patch: Partial<Omit<Book, "id" | "addedAt">>): Promise<void> {
  await guardStorage(() => db.books.update(id, { ...patch, updatedAt: Date.now() }));
}

export async function deleteBook(id: string): Promise<void> {
  // Reading sessions are kept: they are history for the statistics page. So is the progress
  // record of a finished book, so "books completed" doesn't drop when finished books are cleared out.
  await db.transaction("rw", [db.books, db.contents, db.covers, db.progress, db.bookmarks], async () => {
    await db.books.delete(id);
    await db.contents.delete(id);
    await db.covers.delete(id);
    const progress = await db.progress.get(id);
    if (!progress?.completedAt) await db.progress.delete(id);
    await db.bookmarks.where("bookId").equals(id).delete();
  });
  localStorage.removeItem(`fovea:pos:${id}`);
}

export async function getBook(id: string): Promise<Book | undefined> {
  return db.books.get(id);
}

export async function getBookContent(id: string): Promise<BookContent | undefined> {
  return db.contents.get(id);
}

/**
 * Replaces a book's text (e.g. attaching an upload to a barcode-scanned book).
 * Saved positions and bookmarks refer to the old text, so they are reset.
 */
export async function setBookContent(
  id: string,
  chapters: Chapter[],
  extra: Partial<Pick<Book, "source" | "sourceDetail" | "sourceUrl">> = {},
): Promise<void> {
  const now = Date.now();
  const stats = textStats(chapters);
  await guardStorage(() =>
    db.transaction("rw", [db.books, db.contents, db.progress, db.bookmarks], async () => {
      await db.contents.put({ bookId: id, chapters, updatedAt: now });
      await db.books.update(id, { ...stats, ...extra, updatedAt: now });
      const progress = await db.progress.get(id);
      if (progress) {
        await db.progress.put({ ...progress, wordIndex: 0, chapterIndex: 0, percent: 0, completed: false, remainingUnits: undefined, updatedAt: now });
      }
      await db.bookmarks.where("bookId").equals(id).delete();
    }),
  );
  localStorage.removeItem(`fovea:pos:${id}`);
}

/**
 * Adds newly scanned pages to the end of a book. Existing word positions stay valid
 * because nothing before the current end changes. A first chapter titled "" continues
 * the book's last chapter.
 */
export async function appendBookContent(id: string, chapters: Chapter[]): Promise<void> {
  const now = Date.now();
  await guardStorage(() =>
    db.transaction("rw", [db.books, db.contents, db.progress], async () => {
      const existing = await db.contents.get(id);
      const merged: Chapter[] = existing ? existing.chapters.map((c) => ({ ...c, paragraphs: [...c.paragraphs] })) : [];
      for (const [index, chapter] of chapters.entries()) {
        const last = merged[merged.length - 1];
        if (index === 0 && last && !chapter.title) last.paragraphs.push(...chapter.paragraphs);
        else merged.push({ title: chapter.title || `Part ${merged.length + 1}`, paragraphs: [...chapter.paragraphs] });
      }
      const stats = textStats(merged);
      await db.contents.put({ bookId: id, chapters: merged, updatedAt: now });
      await db.books.update(id, { ...stats, updatedAt: now });
      const progress = await db.progress.get(id);
      if (progress && stats.wordCount > 0) {
        const percent = Math.min(100, (progress.wordIndex / stats.wordCount) * 100);
        await db.progress.put({ ...progress, percent, completed: false, remainingUnits: undefined, updatedAt: now });
      }
    }),
  );
}

export async function setCover(id: string, blob: Blob): Promise<void> {
  await guardStorage(() => db.covers.put({ bookId: id, blob }));
}

export async function toggleFavorite(id: string): Promise<void> {
  const book = await db.books.get(id);
  if (book) await db.books.update(id, { favorite: !book.favorite, updatedAt: Date.now() });
}

export async function markOpened(id: string): Promise<void> {
  await db.books.update(id, { lastOpenedAt: Date.now() });
}

export async function setCollections(id: string, collections: string[]): Promise<void> {
  const unique = Array.from(new Set(collections.map((c) => c.trim()).filter(Boolean)));
  await db.books.update(id, { collections: unique, updatedAt: Date.now() });
}

export async function listCollections(): Promise<string[]> {
  const names = (await db.books.orderBy("collections").uniqueKeys()) as string[];
  return names.sort((a, b) => a.localeCompare(b));
}

export interface DuplicateQuery {
  isbn13?: string;
  title?: string;
  authors?: string[];
  contentHash?: string;
}

function lastNames(authors: readonly string[] = []): Set<string> {
  return new Set(authors.map((a) => normalizeForSearch(a).split(" ").pop() ?? "").filter(Boolean));
}

/** Finds a book already in the library that is probably the same book. */
export async function findDuplicate(query: DuplicateQuery): Promise<Book | undefined> {
  if (query.isbn13) {
    const byIsbn = await db.books.where("isbn13").equals(query.isbn13).first();
    if (byIsbn) return byIsbn;
  }
  if (query.contentHash) {
    const byContent = await db.books.where("contentHash").equals(query.contentHash).first();
    if (byContent) return byContent;
  }
  if (!query.title) return undefined;
  const title = normalizeTitle(query.title);
  if (!title) return undefined;
  const wanted = lastNames(query.authors);
  const all = await db.books.toArray();
  return all.find((book) => {
    if (normalizeTitle(book.title) !== title) return false;
    const existing = lastNames(book.authors);
    if (wanted.size === 0 || existing.size === 0) return true;
    return [...wanted].some((name) => existing.has(name));
  });
}
