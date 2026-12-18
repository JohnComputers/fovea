import Dexie, { type EntityTable } from "dexie";
import type {
  Book,
  BookContent,
  Bookmark,
  Progress,
  ReadingSession,
  SpeedTestResult,
  StoredCover,
} from "@/lib/types";

/**
 * Local database. All app data lives here (plus small settings in localStorage).
 * Book text is kept apart from book metadata so the library list stays fast.
 */
export class FoveaDatabase extends Dexie {
  books!: EntityTable<Book, "id">;
  contents!: EntityTable<BookContent, "bookId">;
  covers!: EntityTable<StoredCover, "bookId">;
  progress!: EntityTable<Progress, "bookId">;
  bookmarks!: EntityTable<Bookmark, "id">;
  sessions!: EntityTable<ReadingSession, "id">;
  speedTests!: EntityTable<SpeedTestResult, "id">;

  constructor(name = "fovea") {
    super(name);
    this.version(1).stores({
      books: "id, title, addedAt, lastOpenedAt, isbn13, contentHash, *collections",
      contents: "bookId",
      covers: "bookId",
      progress: "bookId, updatedAt",
      bookmarks: "id, bookId, createdAt",
      sessions: "id, bookId, day, startedAt",
      speedTests: "id, takenAt",
    });
  }
}

export const db = new FoveaDatabase();
