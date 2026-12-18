import type { Bookmark, Progress, ReadingSession } from "@/lib/types";
import { newId } from "@/lib/text";
import { db } from "./schema";
import { guardStorage } from "./storage";

const mirrorKey = (bookId: string) => `fovea:pos:${bookId}`;

interface PositionMirror {
  w: number;
  t: number;
}

/**
 * Synchronous backup of the reading position. IndexedDB writes started while a tab is
 * being closed are not guaranteed to finish; localStorage writes are.
 */
export function writePositionMirror(bookId: string, wordIndex: number, timestamp: number = Date.now()): void {
  try {
    localStorage.setItem(mirrorKey(bookId), JSON.stringify({ w: wordIndex, t: timestamp } satisfies PositionMirror));
  } catch {
    // Storage blocked: IndexedDB still holds the position.
  }
}

export function readPositionMirror(bookId: string): PositionMirror | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(mirrorKey(bookId)) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const { w, t } = parsed as Record<string, unknown>;
    return typeof w === "number" && typeof t === "number" && w >= 0 ? { w: Math.floor(w), t } : null;
  } catch {
    return null;
  }
}

/** Saved progress, with the localStorage backup applied when it is newer. */
export async function loadProgress(bookId: string): Promise<Progress | undefined> {
  const progress = await db.progress.get(bookId);
  const mirror = readPositionMirror(bookId);
  if (progress && mirror && mirror.t > progress.updatedAt) {
    return { ...progress, wordIndex: mirror.w, updatedAt: mirror.t };
  }
  return progress;
}

export async function saveProgress(progress: Progress): Promise<void> {
  writePositionMirror(progress.bookId, progress.wordIndex, progress.updatedAt);
  await guardStorage(() => db.progress.put(progress));
}

/** Applies one reading speed to every book. Returns how many books were updated. */
export async function setWpmForAllBooks(wpm: number): Promise<number> {
  const now = Date.now();
  const bookIds = await db.books.toCollection().primaryKeys();
  return db.progress.where("bookId").anyOf(bookIds).modify((progress) => {
    progress.wpm = wpm;
    progress.updatedAt = now;
  });
}

export async function addBookmark(bookmark: Omit<Bookmark, "id" | "createdAt">): Promise<string> {
  const id = newId();
  await guardStorage(() => db.bookmarks.add({ ...bookmark, id, createdAt: Date.now() }));
  return id;
}

export async function deleteBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

/** Sessions shorter than this with no words read are noise (opened and closed the book). */
const MIN_SESSION_MS = 2000;

export async function recordSession(session: Omit<ReadingSession, "id">): Promise<void> {
  if (session.activeMs < MIN_SESSION_MS && session.wordsRead === 0) return;
  await guardStorage(() => db.sessions.add({ ...session, id: newId() }));
}
