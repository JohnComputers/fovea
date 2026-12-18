import { localDay } from "@/lib/format";
import type { Progress, ReadingSession, SpeedTestResult } from "@/lib/types";

const MINUTE_MS = 60_000;
/** Less reading than this gives a speed too noisy to show. */
const MIN_SPEED_SAMPLE_MS = MINUTE_MS;

export interface StatsSummary {
  booksCompleted: number;
  wordsRead: number;
  activeMs: number;
  /** Words per active minute across all reading, or null with under a minute of reading. */
  averageWpm: number | null;
  rsvpWpm: number | null;
  textWpm: number | null;
  /** Best recommended speed from the speed tests. */
  highestTestedWpm: number | null;
  /** Speed-reading time saved against reading the same words at the baseline speed. */
  timeSavedMs: number;
}

export interface DayStats {
  /** Local calendar day "YYYY-MM-DD". */
  day: string;
  /** Local midnight of that day. */
  date: number;
  activeMs: number;
  wordsRead: number;
  rsvpMs: number;
  rsvpWords: number;
}

export function wordsPerMinute(words: number, ms: number): number | null {
  return ms >= MIN_SPEED_SAMPLE_MS ? Math.round(words / (ms / MINUTE_MS)) : null;
}

export function summarize(
  sessions: readonly ReadingSession[],
  progress: readonly Progress[],
  tests: readonly SpeedTestResult[],
  baselineWpm: number,
): StatsSummary {
  let wordsRead = 0;
  let activeMs = 0;
  let rsvpWords = 0;
  let rsvpMs = 0;
  for (const session of sessions) {
    wordsRead += session.wordsRead;
    activeMs += session.activeMs;
    if (session.mode === "rsvp") {
      rsvpWords += session.wordsRead;
      rsvpMs += session.activeMs;
    }
  }
  const tested = tests.map((test) => test.recommendedWpm).filter((wpm) => wpm > 0);
  const baselineMs = baselineWpm > 0 ? (rsvpWords / baselineWpm) * MINUTE_MS : 0;
  return {
    booksCompleted: progress.filter((item) => item.completed || item.completedAt !== undefined).length,
    wordsRead,
    activeMs,
    averageWpm: wordsPerMinute(wordsRead, activeMs),
    rsvpWpm: wordsPerMinute(rsvpWords, rsvpMs),
    textWpm: wordsPerMinute(wordsRead - rsvpWords, activeMs - rsvpMs),
    highestTestedWpm: tested.length > 0 ? Math.max(...tested) : null,
    timeSavedMs: Math.max(0, baselineMs - rsvpMs),
  };
}

/** One entry per local day for the last `days` days up to today, oldest first; days without reading are zero. */
export function dailySeries(sessions: readonly ReadingSession[], days: number, now: number): DayStats[] {
  const today = new Date(now);
  const series = Array.from({ length: days }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - index)).getTime();
    return { day: localDay(date), date, activeMs: 0, wordsRead: 0, rsvpMs: 0, rsvpWords: 0 };
  });
  const byDay = new Map(series.map((entry) => [entry.day, entry]));
  for (const session of sessions) {
    const entry = byDay.get(session.day);
    if (!entry) continue;
    entry.activeMs += session.activeMs;
    entry.wordsRead += session.wordsRead;
    if (session.mode === "rsvp") {
      entry.rsvpMs += session.activeMs;
      entry.rsvpWords += session.wordsRead;
    }
  }
  return series;
}

/** Evenly spaced axis values covering min..max, on 1/2/5 steps. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  const top = max > min ? max : min + 1;
  const rough = (top - min) / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((multiple) => multiple * power).find((candidate) => candidate >= rough) ?? 10 * power;
  const first = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = first; value < top + step; value += step) {
    ticks.push(Math.round(value * 1e6) / 1e6);
    if (value >= top) break;
  }
  return ticks;
}

/** Show every nth x label so labels never collide; counted back from the latest day. */
export function labelStep(count: number, width: number, minLabelWidth = 48): number {
  const fits = Math.max(1, Math.floor(width / minLabelWidth));
  return Math.max(1, Math.ceil(count / fits));
}
