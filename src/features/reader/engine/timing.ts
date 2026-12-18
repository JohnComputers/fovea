import { FLAG_CHAPTER_END, FLAG_PARAGRAPH_END } from "./tokenize";

export interface TimingOptions {
  pauseOnPunctuation: boolean;
  pauseOnParagraph: boolean;
  pauseOnChapter: boolean;
  adaptiveLongWords: boolean;
}

/** How many word-lengths a word stays on screen after each kind of break. */
export const PAUSE_MULTIPLIER = { clause: 1.5, sentence: 2, paragraph: 2.6, chapter: 4 } as const;

/** Words with more letters than this get extra time, up to +80%. */
const LONG_WORD_LETTERS = 8;
const LONG_WORD_EXTRA_PER_LETTER = 0.08;
const LONG_WORD_MAX_EXTRA = 0.8;

const CLOSERS = `["'”’»)\\]]*`;
const SENTENCE_END = new RegExp(`[.!?…]${CLOSERS}$`, "u");
const CLAUSE_END = new RegExp(`(?:[,;:—–]|--)${CLOSERS}$`, "u");
const LETTER = /[\p{L}\p{N}]/gu;

/** Relative on-screen time of a word; 1 = one word at the chosen WPM. */
export function wordWeight(word: string, flags: number, options: TimingOptions): number {
  let pause = 1;
  if (options.pauseOnPunctuation) {
    if (SENTENCE_END.test(word)) pause = PAUSE_MULTIPLIER.sentence;
    else if (CLAUSE_END.test(word)) pause = PAUSE_MULTIPLIER.clause;
  }
  if (options.pauseOnParagraph && flags & FLAG_PARAGRAPH_END) pause = Math.max(pause, PAUSE_MULTIPLIER.paragraph);
  if (options.pauseOnChapter && flags & FLAG_CHAPTER_END) pause = Math.max(pause, PAUSE_MULTIPLIER.chapter);

  let length = 1;
  if (options.adaptiveLongWords) {
    const letters = word.match(LETTER)?.length ?? 0;
    if (letters > LONG_WORD_LETTERS) {
      length += Math.min(LONG_WORD_MAX_EXTRA, (letters - LONG_WORD_LETTERS) * LONG_WORD_EXTRA_PER_LETTER);
    }
  }
  return pause * length;
}

export function msPerWord(wpm: number): number {
  return 60_000 / wpm;
}

export interface TimingTable {
  weights: Float32Array;
  /** cumulative[i] = sum of weights[0..i-1]; length is words + 1. */
  cumulative: Float64Array;
}

export function buildTimingTable(words: readonly string[], flags: Uint8Array, options: TimingOptions): TimingTable {
  const weights = new Float32Array(words.length);
  const cumulative = new Float64Array(words.length + 1);
  for (let i = 0; i < words.length; i++) {
    const weight = wordWeight(words[i], flags[i] ?? 0, options);
    weights[i] = weight;
    cumulative[i + 1] = cumulative[i] + weight;
  }
  return { weights, cumulative };
}

/** Reading time from word `from` (inclusive) to `to` (exclusive). */
export function timeBetween(table: TimingTable, from: number, to: number, wpm: number): number {
  const last = table.weights.length;
  const a = Math.min(Math.max(from, 0), last);
  const b = Math.min(Math.max(to, 0), last);
  return Math.max(0, table.cumulative[b] - table.cumulative[a]) * msPerWord(wpm);
}

export function remainingMs(table: TimingTable, index: number, wpm: number): number {
  return timeBetween(table, index, table.weights.length, wpm);
}

/** Word index that lies `deltaMs` of reading time before (negative) or after (positive) `index`. */
export function indexAfterTime(table: TimingTable, index: number, deltaMs: number, wpm: number): number {
  const count = table.weights.length;
  if (count === 0) return 0;
  const from = Math.min(Math.max(index, 0), count - 1);
  const target = table.cumulative[from] + deltaMs / msPerWord(wpm);
  if (target <= 0) return 0;
  let low = 0;
  let high = count - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (table.cumulative[mid] <= target) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
