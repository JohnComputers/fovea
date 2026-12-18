import { describe, expect, test } from "vitest";
import type { Progress, ReadingSession, SpeedTestResult } from "@/lib/types";
import { dailySeries, labelStep, niceTicks, summarize, wordsPerMinute } from "./stats";

const MINUTE = 60_000;

function session(day: string, mode: ReadingSession["mode"], minutes: number, words: number): ReadingSession {
  return { id: `${day}-${mode}-${words}`, bookId: "b", mode, day, startedAt: 0, endedAt: 0, activeMs: minutes * MINUTE, wordsRead: words, startWord: 0, endWord: words };
}

function progress(patch: Partial<Progress>): Progress {
  return { bookId: "b", wordIndex: 0, chapterIndex: 0, wpm: 300, percent: 0, totalReadingMs: 0, completed: false, updatedAt: 0, ...patch };
}

const test1 = { recommendedWpm: 350 } as SpeedTestResult;
const test2 = { recommendedWpm: 425 } as SpeedTestResult;

describe("summarize", () => {
  test("totals reading, splits speeds by mode and counts finished books", () => {
    const sessions = [session("2026-01-01", "rsvp", 10, 4000), session("2026-01-02", "rsvp", 5, 2000), session("2026-01-02", "text", 10, 2500)];
    const books = [progress({ completed: true, completedAt: 5 }), progress({ completedAt: 9 }), progress({})];
    const summary = summarize(sessions, books, [test1, test2], 250);
    expect(summary.wordsRead).toBe(8500);
    expect(summary.activeMs).toBe(25 * MINUTE);
    expect(summary.averageWpm).toBe(340);
    expect(summary.rsvpWpm).toBe(400);
    expect(summary.textWpm).toBe(250);
    expect(summary.booksCompleted).toBe(2);
    expect(summary.highestTestedWpm).toBe(425);
    // 6,000 speed-read words take 24 min at 250 WPM; they took 15 min.
    expect(summary.timeSavedMs).toBe(9 * MINUTE);
  });

  test("never reports negative time saved or speeds from tiny samples", () => {
    const summary = summarize([session("2026-01-01", "rsvp", 10, 1000), session("2026-01-01", "text", 0.5, 300)], [], [], 250);
    expect(summary.timeSavedMs).toBe(0);
    expect(summary.textWpm).toBeNull();
    expect(summary.highestTestedWpm).toBeNull();
    expect(summarize([], [], [], 250).averageWpm).toBeNull();
  });
});

describe("dailySeries", () => {
  test("fills every day up to today and adds sessions to their day", () => {
    const now = new Date(2026, 2, 3, 15, 30).getTime();
    const series = dailySeries(
      [session("2026-03-01", "rsvp", 4, 1200), session("2026-03-03", "text", 2, 400), session("2026-03-03", "rsvp", 1, 300), session("2026-02-01", "rsvp", 9, 9)],
      7,
      now,
    );
    expect(series.map((day) => day.day)).toEqual(["2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02", "2026-03-03"]);
    expect(series[4]).toMatchObject({ activeMs: 4 * MINUTE, wordsRead: 1200, rsvpWords: 1200 });
    expect(series[6]).toMatchObject({ activeMs: 3 * MINUTE, wordsRead: 700, rsvpMs: MINUTE, rsvpWords: 300 });
    expect(series[5].activeMs).toBe(0);
  });
});

describe("chart helpers", () => {
  test("words per minute needs a minute of reading", () => {
    expect(wordsPerMinute(500, 2 * MINUTE)).toBe(250);
    expect(wordsPerMinute(500, 30_000)).toBeNull();
  });

  test("axis ticks are round numbers that cover the data", () => {
    expect(niceTicks(0, 23)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(0, 0)).toEqual([0, 0.5, 1]);
    expect(niceTicks(270, 455)).toEqual([250, 300, 350, 400, 450, 500]);
  });

  test("label step keeps labels apart", () => {
    expect(labelStep(7, 400)).toBe(1);
    expect(labelStep(90, 300)).toBe(15);
  });
});
