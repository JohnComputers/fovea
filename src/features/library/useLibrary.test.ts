import { describe, expect, test } from "vitest";
import type { Book, Progress } from "@/lib/types";
import { collectionNames, filterAndSort, matchesQuery, pickCurrentBook, readingState, timeLeftMs, type LibraryEntry } from "./useLibrary";

function entry(id: string, book: Partial<Book> = {}, progress: Partial<Progress> | null = {}): LibraryEntry {
  return {
    book: {
      id,
      title: `Book ${id}`,
      authors: [],
      source: "txt",
      hasText: true,
      wordCount: 1000,
      chapterCount: 1,
      favorite: false,
      collections: [],
      addedAt: 0,
      updatedAt: 0,
      ...book,
    },
    progress:
      progress === null
        ? undefined
        : { bookId: id, wordIndex: 0, chapterIndex: 0, wpm: 300, percent: 0, totalReadingMs: 0, completed: false, updatedAt: 0, ...progress },
  };
}

describe("library helpers", () => {
  test("works out the reading state", () => {
    expect(readingState(entry("a"))).toBe("not-started");
    expect(readingState(entry("a", {}, null))).toBe("not-started");
    expect(readingState(entry("a", {}, { wordIndex: 10 }))).toBe("reading");
    expect(readingState(entry("a", {}, { totalReadingMs: 5000 }))).toBe("reading");
    expect(readingState(entry("a", {}, { completed: true, wordIndex: 999 }))).toBe("completed");
  });

  test("estimates time left from saved units, else from words", () => {
    expect(timeLeftMs(entry("a", {}, { wordIndex: 400, wpm: 300 }))).toBe(120_000);
    expect(timeLeftMs(entry("a", {}, { remainingUnits: 900, wpm: 300 }))).toBe(180_000);
    expect(timeLeftMs(entry("a", { hasText: false }))).toBeNull();
  });

  test("searches titles, authors and collections, ignoring case and accents", () => {
    const book = entry("a", { title: "Les Misérables", authors: ["Victor Hugo"], collections: ["Classics"] });
    expect(matchesQuery(book, "miserables hugo")).toBe(true);
    expect(matchesQuery(book, "classics")).toBe(true);
    expect(matchesQuery(book, "dickens")).toBe(false);
    expect(matchesQuery(book, "  ")).toBe(true);
  });

  test("filters shelves and sorts", () => {
    const entries = [
      entry("1", { title: "The Zebra", authors: ["Ann Young"], addedAt: 1, favorite: true }, { wordIndex: 5 }),
      entry("2", { title: "An Apple", authors: ["Bo Adams"], addedAt: 3, collections: ["Fruit"] }),
      entry("3", { title: "Middle", addedAt: 2, lastOpenedAt: 50 }, { completed: true, percent: 100 }),
    ];
    const ids = (list: LibraryEntry[]) => list.map((item) => item.book.id);
    expect(ids(filterAndSort(entries, "all", "", "title"))).toEqual(["2", "3", "1"]);
    expect(ids(filterAndSort(entries, "all", "", "added"))).toEqual(["2", "3", "1"]);
    expect(ids(filterAndSort(entries, "all", "", "recent"))).toEqual(["3", "2", "1"]);
    expect(ids(filterAndSort(entries, "all", "", "author"))).toEqual(["2", "1", "3"]);
    expect(ids(filterAndSort(entries, "reading", "", "title"))).toEqual(["1"]);
    expect(ids(filterAndSort(entries, "not-started", "", "title"))).toEqual(["2"]);
    expect(ids(filterAndSort(entries, "completed", "", "title"))).toEqual(["3"]);
    expect(ids(filterAndSort(entries, "favorites", "", "title"))).toEqual(["1"]);
    expect(ids(filterAndSort(entries, "collection:Fruit", "", "title"))).toEqual(["2"]);
    expect(collectionNames(entries)).toEqual(["Fruit"]);
  });

  test("picks the most recently opened unfinished book", () => {
    const entries = [
      entry("old", { lastOpenedAt: 10 }, { wordIndex: 3 }),
      entry("new", { lastOpenedAt: 20 }, { wordIndex: 3 }),
      entry("done", { lastOpenedAt: 30 }, { completed: true }),
      entry("empty", { lastOpenedAt: 40, hasText: false }),
    ];
    expect(pickCurrentBook(entries)?.book.id).toBe("new");
  });
});
