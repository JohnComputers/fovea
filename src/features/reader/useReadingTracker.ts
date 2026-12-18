import { useEffect, useState } from "react";
import { toast } from "@/components/ui/Toast";
import { recordSession, saveProgress } from "@/lib/db/reading";
import { errorMessage } from "@/lib/errors";
import { localDay } from "@/lib/format";
import { WPM_MAX, WPM_MIN, clamp } from "@/lib/settings";
import type { Progress, ReadingMode } from "@/lib/types";
import type { TimingTable } from "./engine/timing";
import { chapterAt, type TokenizedBook } from "./engine/tokenize";

const SAVE_INTERVAL_MS = 2000;

interface SessionDraft {
  mode: ReadingMode;
  startedAt: number;
  activeMs: number;
  wordsRead: number;
  startWord: number;
  wpm?: number;
}

/** Position as a share of the book; the last word is 100%. */
export function percentOf(wordIndex: number, wordCount: number): number {
  return wordCount > 1 ? (wordIndex / (wordCount - 1)) * 100 : 0;
}

/**
 * Owns a book's progress while it is open: position, speed, completion and reading time.
 * Saves every couple of seconds and whenever flushed, and groups reading time into
 * sessions for the statistics page.
 */
export class ReadingTracker {
  private readonly bookId: string;
  private readonly book: TokenizedBook;
  private progress: Progress;
  private table: TimingTable | null = null;
  private session: SessionDraft | null = null;
  private isDirty = false;
  private hasReportedError = false;

  constructor(bookId: string, book: TokenizedBook, initial: Progress) {
    this.bookId = bookId;
    this.book = book;
    const wordIndex = clamp(Math.floor(initial.wordIndex), 0, Math.max(0, book.words.length - 1));
    this.progress = {
      ...initial,
      wordIndex,
      chapterIndex: chapterAt(book, wordIndex),
      percent: percentOf(wordIndex, book.words.length),
    };
  }

  get current(): Progress {
    return this.progress;
  }

  setTimingTable(table: TimingTable): void {
    this.table = table;
    this.update({});
  }

  setPosition(wordIndex: number): void {
    const index = clamp(Math.floor(wordIndex), 0, Math.max(0, this.book.words.length - 1));
    if (index === this.progress.wordIndex) return;
    this.update({
      wordIndex: index,
      chapterIndex: chapterAt(this.book, index),
      percent: percentOf(index, this.book.words.length),
    });
  }

  setWpm(wpm: number): void {
    const value = clamp(Math.round(wpm), WPM_MIN, WPM_MAX);
    if (value !== this.progress.wpm) this.update({ wpm: value });
  }

  /** Adds reading done since the last call. Changing mode starts a new session. */
  addReading(mode: ReadingMode, activeMs: number, wordsRead: number, wpm?: number): void {
    const ms = Math.max(0, activeMs);
    const words = Math.max(0, Math.round(wordsRead));
    if (ms === 0 && words === 0) return;
    if (this.session && this.session.mode !== mode) this.closeSession();
    const now = Date.now();
    const draft = this.session ?? {
      mode,
      startedAt: now - ms,
      activeMs: 0,
      wordsRead: 0,
      startWord: Math.max(0, this.progress.wordIndex - words),
    };
    this.session = { ...draft, activeMs: draft.activeMs + ms, wordsRead: draft.wordsRead + words, wpm: wpm ?? draft.wpm };
    this.update({ totalReadingMs: this.progress.totalReadingMs + ms, startedAt: this.progress.startedAt ?? now - ms });
  }

  markCompleted(): void {
    if (this.progress.completed) return;
    this.update({ completed: true, completedAt: Date.now() });
    this.save();
  }

  /** Starts the book again from the first word. completedAt stays, so the book still counts as finished once. */
  restart(): void {
    this.update({ wordIndex: 0, chapterIndex: 0, percent: 0, completed: false });
    this.save();
  }

  save(): void {
    if (!this.isDirty) return;
    this.isDirty = false;
    this.progress = { ...this.progress, updatedAt: Date.now() };
    saveProgress(this.progress).catch(this.reportError);
  }

  /** Saves now and closes the reading session (page hidden, closed or left). */
  flush(): void {
    this.save();
    this.closeSession();
  }

  private closeSession(): void {
    const session = this.session;
    this.session = null;
    if (!session) return;
    recordSession({
      bookId: this.bookId,
      mode: session.mode,
      day: localDay(session.startedAt),
      startedAt: session.startedAt,
      endedAt: Date.now(),
      activeMs: Math.round(session.activeMs),
      wordsRead: session.wordsRead,
      startWord: session.startWord,
      endWord: this.progress.wordIndex,
      wpm: session.mode === "rsvp" ? session.wpm : undefined,
    }).catch(this.reportError);
  }

  private update(patch: Partial<Progress>): void {
    const next = { ...this.progress, ...patch };
    this.progress = { ...next, remainingUnits: this.remainingUnits(next.wordIndex) };
    this.isDirty = true;
  }

  private remainingUnits(wordIndex: number): number {
    const total = this.book.words.length;
    if (!this.table) return total - wordIndex;
    return this.table.cumulative[total] - this.table.cumulative[wordIndex];
  }

  private readonly reportError = (error: unknown): void => {
    if (this.hasReportedError) return;
    this.hasReportedError = true;
    toast(`Your reading position couldn't be saved. ${errorMessage(error)}`, { tone: "error", durationMs: 10_000 });
  };
}

/** One tracker per open book; saves on a timer, when the page is hidden or closed, and on unmount. */
export function useReadingTracker(bookId: string, book: TokenizedBook, initial: Progress): ReadingTracker {
  const [tracker] = useState(() => new ReadingTracker(bookId, book, initial));

  useEffect(() => {
    const interval = window.setInterval(() => tracker.save(), SAVE_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") tracker.flush();
    };
    const handlePageHide = () => tracker.flush();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      tracker.flush();
    };
  }, [tracker]);

  return tracker;
}
